import io
import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from app.config import MAX_STATE, MAX_UPLOAD
from app.images import encode
from app.main import application

from .scenarios import ROOT, SCENARIOS, rect, region


def state(project, **fields):
    return {**{key: project[key] for key in ("name", "revision", "regions", "reference")}, **fields}


class APITests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="facade-testing-")
        self.addCleanup(directory.cleanup)
        self.app = application(Path(directory.name))
        self.client = TestClient(self.app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

    def create(self, name="Test exterior"):
        response = self.client.post("/api/projects", json={"name": name})
        self.assertEqual(response.status_code, 201, response.text)
        project = response.json()
        return f'/api/projects/{project["id"]}', project

    def upload(self, url, project, raw=None, content_type="image/jpeg"):
        if raw is None:
            raw = (ROOT / "sample_data/bungalow.jpg").read_bytes()
        return self.client.post(f'{url}/image?revision={project["revision"]}', content=raw,
                                headers={"Content-Type": content_type})

    def save(self, url, value):
        response = self.client.put(url, json=value)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_health_documentation_catalogue_and_missing_project(self):
        self.assertEqual(self.client.get("/api/health").json()["status"], "ok")
        self.assertEqual(self.client.get("/docs").status_code, 200)
        schema = self.client.get("/openapi.json").json()
        self.assertIn("/api/projects/{project_id}/report", schema["paths"])
        self.assertEqual(len({row["category"] for row in self.client.get("/api/materials").json()}), 7)
        self.assertEqual(self.client.get("/api/projects/no-uuid").status_code, 422)
        self.assertEqual(self.client.get(f"/api/projects/{uuid4()}").status_code, 404)

    def test_image_rejections_and_revision_guard(self):
        url, project = self.create()
        noise = Image.effect_noise((640, 480), 35).convert("RGB")
        cases = [
            (b"", "non-empty"), (b"not an image", "valid JPG"), (encode(noise, "GIF"), "valid JPG"),
            (encode(Image.new("RGB", (200, 100))), "480 px"),
            (encode(Image.new("RGB", (640, 480))), "too dark"),
            (encode(Image.new("RGB", (640, 480), "white")), "overexposed"),
        ]
        for raw, message in cases:
            with self.subTest(message=message):
                response = self.upload(url, project, raw)
                self.assertEqual(response.status_code, 422, response.text)
                self.assertIn(message, response.json()["message"])
        self.assertEqual(self.upload(url, project, b"x" * (MAX_UPLOAD + 1)).status_code, 413)
        self.assertEqual(self.client.put(url, content=iter([b" " * MAX_STATE, b" x"])).status_code, 413)
        self.assertEqual(self.client.post("/api/projects", json={"name": "Unwanted"},
                                          headers={"Origin": "https://example.org"}).status_code, 403)
        img = self.upload(url, project)
        self.assertEqual(img.status_code, 200, img.text)
        self.assertEqual(self.upload(url, project).status_code, 409)
        self.assertEqual(self.client.get(url).json()["revision"], 1)

    def test_two_simultaneous_saves_cannot_overwrite_each_other(self):
        url, project = self.create()
        def rename(name):
            return self.client.put(url, json=state(project, name=name))
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(rename, ("Window A", "Window B")))
        self.assertEqual(sorted(response.status_code for response in responses), [200, 409])
        winner = next(response.json()["name"] for response in responses if response.status_code == 200)
        self.assertEqual(self.client.get(url).json()["name"], winner)

    def test_rate_snapshot_and_variant_isolation(self):
        url, project = self.create()
        project = self.upload(url, project).json()
        wall = region("Living room facade", "wall", rect(.15, .15, .66, .6), "sage", 100)
        project = self.save(url, state(project, regions=[wall]))
        self.assertEqual(self.client.post(f"{url}/preview").status_code, 200)
        first = self.client.post(f"{url}/estimate").json()
        variant = self.client.post(f"{url}/variants", json={"name": "Alternative"}).json()
        self.assertEqual(variant["variant_of"], project["id"])
        self.assertEqual(variant["image"]["width"], project["image"]["width"])
        edited = variant["regions"]
        edited[0]["assignment"]["inputs"]["material_rate"] = 850
        variant_url = f'/api/projects/{variant["id"]}'
        updated = self.save(variant_url, state(variant, regions=edited))
        self.assertIsNotNone(updated["preview_url"])
        self.assertEqual(self.client.get(updated["preview_url"]).status_code, 200)
        self.assertGreater(self.client.post(f"{variant_url}/estimate").json()["grand_total"], first["grand_total"])
        self.assertEqual(self.client.post(f"{url}/estimate").json(), first)
        invalid = self.client.put(url, json=state(project, regions=[
            region("Incompatible", "railing", rect(.1, .1, .5, .5), "sage"),
        ]))
        self.assertEqual(invalid.status_code, 422)
        self.assertEqual(self.client.get(url).json()["revision"], project["revision"])

    def test_replacing_photo_resets_design_without_changing_variant_original(self):
        url, project = self.create()
        project = self.upload(url, project).json()
        project = self.save(url, state(project, regions=[region("Wall", "wall", rect(.2, .2, .8, .8), "sage", 20)]))
        variant = self.client.post(f"{url}/variants", json={"name": "Keep original"}).json()
        variant_url = f'/api/projects/{variant["id"]}'
        original = self.client.get(f"{variant_url}/image?original=true").content
        second = (ROOT / "sample_data/two-storey.jpg").read_bytes()
        updated = self.upload(url, project, second).json()
        self.assertEqual(updated["regions"], [])
        self.assertEqual(self.client.get(f"{url}/image?original=true").content, second)
        self.assertEqual(self.client.get(f"{variant_url}/image?original=true").content, original)

    def test_report_before_measurement_gives_helpful_message(self):
        url, project = self.create()
        self.assertEqual(self.client.get(f"{url}/report").status_code, 409)
        project = self.upload(url, project).json()
        self.save(url, state(project, regions=[region("Wall", "wall", rect(.2, .2, .8, .8), "sage")]))
        self.assertEqual(self.client.get(f"{url}/report").status_code, 409)

    def test_two_complete_renovations(self):
        export = os.environ.get("FACADE_EXPORT_EXAMPLES") == "1"
        for scenario in SCENARIOS:
            with self.subTest(scenario=scenario["slug"]):
                url, project = self.create(scenario["name"])
                raw = (ROOT / f'sample_data/{scenario["slug"]}.jpg').read_bytes()
                content_type = "image/jpeg"
                if scenario["slug"] == "two-storey":
                    photo = Image.open(io.BytesIO(raw))
                    photo.thumbnail((1440, 1440))
                    raw = encode(photo.convert("RGB"))
                    content_type = "image/png"
                upload = self.upload(url, project, raw, content_type)
                self.assertEqual(upload.status_code, 200, upload.text)
                project = upload.json()
                self.assertEqual(self.client.get(f"{url}/image?original=true").content, raw)
                project = self.save(url, state(project, regions=scenario["regions"], reference=scenario["reference"]))
                preview = self.client.post(f"{url}/preview")
                self.assertEqual(preview.status_code, 200, preview.text)
                png = self.client.get(preview.json()["url"]).content
                source = np.asarray(Image.open(io.BytesIO(self.client.get(f"{url}/image").content)))
                result = np.asarray(Image.open(io.BytesIO(png)))
                self.assertEqual(source.shape, result.shape)
                visible = np.zeros(source.shape[:2], dtype=bool)
                for surface in scenario["regions"]:
                    mask = self.client.get(f'{url}/regions/{surface["id"]}/mask')
                    self.assertEqual(mask.status_code, 200)
                    pixels = np.asarray(Image.open(io.BytesIO(mask.content))) == 255
                    if surface["assignment"]:
                        self.assertFalse(np.any(pixels & visible))
                        self.assertTrue(np.any(result[pixels] != source[pixels]))
                        visible |= pixels
                self.assertTrue(np.array_equal(result[~visible], source[~visible]))
                estimate = self.client.post(f"{url}/estimate").json()
                self.assertGreater(estimate["grand_total"], 0)
                self.assertEqual(len(estimate["rows"]), sum(bool(row["assignment"]) for row in scenario["regions"]))
                reopened = self.client.get(url).json()
                self.assertEqual(reopened["regions"], project["regions"])
                self.assertIsNotNone(reopened["preview_url"])
                response = self.client.get(f"{url}/report")
                self.assertEqual(response.status_code, 200, response.text[:150])
                self.assertEqual(response.headers["content-type"], "application/pdf")
                pdf = PdfReader(io.BytesIO(response.content))
                report_text = " ".join(page.extract_text() for page in pdf.pages)
                self.assertIn(scenario["name"], report_text)
                self.assertIn(f'INR {estimate["grand_total"]:,.2f}', report_text)
                self.assertIn("Assumptions and limitations", report_text)
                self.assertGreaterEqual(sum(len(page.images) for page in pdf.pages), 2)
                if export:
                    folder = ROOT / "sample_data/examples" / scenario["slug"]
                    folder.mkdir(parents=True, exist_ok=True)
                    (folder / "preview.png").write_bytes(png)
                    (folder / "report.pdf").write_bytes(response.content)
                    durable = {key: project[key] for key in ("name", "regions", "reference")}
                    (folder / "estimate.json").write_text(json.dumps(estimate, indent=2) + "\n", encoding="utf-8")
                    (folder / "design.json").write_text(json.dumps(durable, indent=2) + "\n", encoding="utf-8")
