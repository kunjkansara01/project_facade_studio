from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.config import ROOT
from app.hosted_workspace import COOKIE
from app.main import application


class HostedWorkspaceTests(unittest.TestCase):
    def test_isolation_origin_and_persistence_after_restart(self):
        origin = "https://demo.example.org"
        with TemporaryDirectory() as directory, patch("app.main.PUBLIC_ORIGIN", origin), patch(
            "app.http_policy.PUBLIC_ORIGIN", origin
        ), patch.dict("os.environ", {"FACADE_SESSION_SECRET": "test-only-secret-for-cookie-signing"}):
            data = Path(directory)
            app = application(data)
            with TestClient(app, base_url=origin) as owner, TestClient(app, base_url=origin) as visitor:
                self.assertEqual(owner.get("/api/projects").status_code, 403)
                self.assertEqual(owner.get("/").status_code, 200)
                self.assertEqual(visitor.get("/").status_code, 200)
                self.assertEqual(owner.post("/api/projects", json={"name": "Rejected"}).status_code, 403)
                created = owner.post("/api/projects", json={"name": "Demo"}, headers={"Origin": origin})
                self.assertEqual(created.status_code, 201, created.text)
                project = created.json()
                url = f'/api/projects/{project["id"]}'
                jpg = (ROOT / "sample_data" / "bungalow.jpg").read_bytes()
                upload = owner.post(f"{url}/image?revision=0", content=jpg,
                                    headers={"Origin": origin, "Content-Type": "image/jpeg"})
                self.assertEqual(upload.status_code, 200, upload.text)
                self.assertEqual(visitor.get("/api/projects").json(), [])
                self.assertEqual(visitor.get(url).status_code, 404)
                cookie = owner.cookies.get(COOKIE)
            with TestClient(application(data), base_url=origin) as reopened:
                reopened.cookies.set(COOKIE, cookie)
                self.assertEqual(reopened.get(url).json()["name"], "Demo")
                self.assertEqual(reopened.get(f"{url}/image?original=true").content, jpg)
                reopened.cookies.set(COOKIE, cookie[:-1] + ("0" if cookie[-1] != "0" else "1"))
                self.assertEqual(reopened.get(url).status_code, 403)
