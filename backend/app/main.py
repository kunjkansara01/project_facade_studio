"""REST API and production frontend for Facade Studio."""
import io
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import UUID
from urllib.parse import urlsplit

import numpy as np
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from PIL import Image
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles

from .catalogue import CATALOGUE, resolve_materials
from .agent_planner import PlanningRequest, plan
from .config import MAX_UPLOAD, PUBLIC_ORIGIN, ROOT
from .database import EditConflict, MissingProject, Store
from .estimate import estimate
from .geometry import rasterize
from .http_policy import RequestPolicy, problem
from .hosted_workspace import HostedWorkspace
from .images import encode, prepare, render
from .report import create_report
from .schemas import Material, ProjectName, ProjectUpdate, Reference, Region

logger = logging.getLogger("uvicorn.error")


def public(project: dict) -> dict:
    safe = {key: value for key, value in project.items() if key not in {"snapshots", "image_id"}}
    if project["image"]:
        url = f'/api/projects/{project["id"]}/image'
        safe["image"] = {**project["image"], "url": f'{url}?version={project["image_id"]}'}
    if project["preview_revision"] is not None:
        safe["preview_url"] = f'/api/projects/{project["id"]}/preview?version={project["revision"]}'
    else:
        safe["preview_url"] = None
    return safe


def require_image(project: dict):
    if project["image"] is None:
        raise HTTPException(409, "Upload an exterior photograph first.")


def visual_state(regions: list[dict]) -> list[tuple]:
    return [(region["id"], region["category"], region["points"],
             (region["assignment"] or {}).get("material_id")) for region in regions]


def design(project: dict):
    require_image(project)
    regions = [Region.model_validate(region) for region in project["regions"]]
    reference = Reference.model_validate(project["reference"]) if project["reference"] else None
    materials = {key: Material.model_validate(value) for key, value in project["snapshots"].items()}
    size = project["image"]["width"], project["image"]["height"]
    owners, overlaps = rasterize(regions, size)
    return regions, reference, materials, owners, overlaps


def application(data_dir: Path | None = None) -> FastAPI:
    if data_dir is None and os.getenv("FACADE_DATABASE_URL"):
        from .postgres import PostgresStore
        store = PostgresStore.from_environment()
    else:
        store = Store(data_dir) if data_dir is not None else Store()

    @asynccontextmanager
    async def lifespan(_app):
        await run_in_threadpool(store.initialize)
        yield

    app = FastAPI(title="Facade Studio", version="1.0.0", lifespan=lifespan,
                  description="Local exterior renovation preview and advisory estimate API.")
    app.add_middleware(RequestPolicy)
    hosts = ["127.0.0.1", "localhost", "testserver"]
    if PUBLIC_ORIGIN:
        hosts = [urlsplit(PUBLIC_ORIGIN).hostname]
        app.add_middleware(HostedWorkspace, store=store, secret=os.environ["FACADE_SESSION_SECRET"].encode())
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    @app.exception_handler(RequestValidationError)
    async def invalid(_request, exc):
        errors = [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in exc.errors()]
        return problem(422, errors[0]["message"] if errors else "Some fields are invalid.", errors=errors)

    @app.exception_handler(HTTPException)
    async def http_error(_request, exc):
        return problem(exc.status_code, str(exc.detail))

    @app.exception_handler(MissingProject)
    async def missing(_request, _exc):
        return problem(404, "This project could not be found.")

    @app.exception_handler(EditConflict)
    async def conflict(_request, _exc):
        return problem(409, "This project changed in another window. Reopen it before saving again.")

    @app.exception_handler(Exception)
    async def unexpected(_request, exc):
        logger.error("Facade Studio request failed", exc_info=exc)
        return problem(500, "The request could not be completed. Your saved project is still available.")

    @app.get("/api/health")
    def health():
        return {"status": "ok", "preview": "deterministic"}

    @app.get("/api/materials")
    def materials() -> list[Material]:
        return list(CATALOGUE.values())

    @app.get("/api/projects")
    def list_projects():
        return store.listing()

    @app.post("/api/projects", status_code=201)
    def create_project(value: ProjectName):
        return public(store.create(value.name))

    @app.get("/api/projects/{project_id}")
    def get_project(project_id: UUID):
        return public(store.get(str(project_id)))

    @app.post("/api/projects/{project_id}/agent/plan")
    def agent_plan(project_id: UUID, value: PlanningRequest):
        if PUBLIC_ORIGIN:
            store.get(str(project_id))
            return {"source": "fallback"}
        return plan(value, store.get(str(project_id)))

    @app.get("/api/projects/{project_id}/agent/alternatives/{region_id}")
    def agent_alternatives(project_id: UUID, region_id: UUID):
        regions, reference, materials, owners, overlaps = design(store.get(str(project_id)))
        region = next((item for item in regions if item.id == region_id), None)
        if not region:
            raise HTTPException(404, "Select an existing region first.")
        key = str(region_id)
        baseline = estimate(regions, materials, reference, owners, overlaps)
        current = next((row.get("total") for row in baseline["rows"] if row["region_id"] == key), None)
        options = []
        for material in CATALOGUE.values():
            if region.category not in material.compatible or (key in materials and material.id == materials[key].id):
                continue
            result = estimate(regions, {**materials, key: material}, reference, owners, overlaps)
            row = next(row for row in result["rows"] if row["region_id"] == key)
            if row.get("total") is not None and (current is None or row["total"] < current):
                options.append({"region_id": key, "material_id": material.id, "name": material.name,
                                "total": row["total"], "project_total": result["grand_total"]})
        return {"current": current, "options": sorted(options, key=lambda item: item["total"])[:3]}

    @app.put("/api/projects/{project_id}")
    def save_project(project_id: UUID, value: ProjectUpdate):
        key = str(project_id)
        current = store.get(key)
        if current["revision"] != value.revision:
            raise EditConflict
        if value.regions or value.reference:
            require_image(current)
        try:
            resolved = resolve_materials(value.regions, current["snapshots"])
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        changed_regions = [region.model_dump(mode="json") for region in value.regions]
        retain_preview = visual_state(current["regions"]) == visual_state(changed_regions)
        return public(store.update(key, value, {k: v.model_dump() for k, v in resolved.items()}, retain_preview))

    @app.post("/api/projects/{project_id}/variants", status_code=201)
    def variant(project_id: UUID, value: ProjectName):
        return public(store.duplicate(str(project_id), value.name))

    @app.post("/api/projects/{project_id}/image", openapi_extra={
        "requestBody": {"required": True, "content": {
            "image/jpeg": {"schema": {"type": "string", "format": "binary"}},
            "image/png": {"schema": {"type": "string", "format": "binary"}},
        }},
    })
    async def upload(project_id: UUID, request: Request, revision: int = Query(ge=0)):
        key = str(project_id)
        current = await run_in_threadpool(store.get, key)
        if current["revision"] != revision:
            raise EditConflict
        raw = bytearray()
        async for part in request.stream():
            if len(raw) + len(part) > MAX_UPLOAD:
                raise HTTPException(413, f"Choose a photo under {MAX_UPLOAD / 1024**2:g} MB.")
            raw.extend(part)
        try:
            original = bytes(raw)
            del raw
            processed, metadata = await run_in_threadpool(prepare, original)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        saved = await run_in_threadpool(store.replace_image, key, revision, original, processed, metadata)
        return public(saved)

    @app.get("/api/projects/{project_id}/image")
    def project_image(project_id: UUID, original: bool = False):
        project = store.get(str(project_id))
        require_image(project)
        mime = "image/jpeg" if original and project["image"]["format"] == "JPEG" else "image/png"
        return Response(store.image(project["image_id"], original), media_type=mime)

    def generate(project: dict, source: bytes, regions: list, materials: dict, owners: np.ndarray) -> bytes:
        assignments = {i: materials[str(region.id)] for i, region in enumerate(regions, 1)
                       if str(region.id) in materials}
        if not assignments:
            raise HTTPException(409, "Assign a material to at least one region.")
        if not any(np.any(owners == index) for index in assignments):
            raise HTTPException(409, "Assigned regions have no visible pixels. Review overlaps and openings.")
        preview = render(source, owners, assignments)
        store.save_output(project["id"], project["revision"], preview, encode(Image.fromarray(owners)))
        return preview

    @app.post("/api/projects/{project_id}/preview")
    def create_preview(project_id: UUID):
        project = store.get(str(project_id))
        regions, _, assignments, owners, _ = design(project)
        source = store.image(project["image_id"])
        generate(project, source, regions, assignments, owners)
        return {"url": f"/api/projects/{project_id}/preview?version={project['revision']}",
                "type": "deterministic"}

    @app.get("/api/projects/{project_id}/preview")
    def get_preview(project_id: UUID):
        project = store.get(str(project_id))
        preview = store.output(project["id"], project["revision"])
        if preview is None:
            raise HTTPException(404, "Generate a preview for this design first.")
        return Response(preview, media_type="image/png")

    @app.get("/api/projects/{project_id}/regions/{region_id}/mask")
    def region_mask(project_id: UUID, region_id: UUID):
        project = store.get(str(project_id))
        require_image(project)
        index = next((i for i, region in enumerate(project["regions"], 1) if region["id"] == str(region_id)), None)
        if index is None:
            raise HTTPException(404, "This region could not be found.")
        saved = store.output(project["id"], project["revision"], "owners")
        owners = np.asarray(Image.open(io.BytesIO(saved))) if saved else design(project)[3]
        return Response(encode(Image.fromarray((owners == index).astype(np.uint8) * 255)), media_type="image/png")

    @app.post("/api/projects/{project_id}/estimate")
    def calculate(project_id: UUID):
        project = store.get(str(project_id))
        regions, reference, assignments, owners, overlaps = design(project)
        return estimate(regions, assignments, reference, owners, overlaps)

    @app.get("/api/projects/{project_id}/report")
    def report(project_id: UUID):
        project = store.get(str(project_id))
        regions, reference, assignments, owners, overlaps = design(project)
        calculation = estimate(regions, assignments, reference, owners, overlaps)
        if not any("total" in row for row in calculation["rows"]):
            raise HTTPException(409, "Add a measured region with a material before downloading the report.")
        original = store.image(project["image_id"])
        preview = store.output(project["id"], project["revision"])
        if preview is None:
            preview = generate(project, original, regions, assignments, owners)
        pdf = create_report(project, original, preview, calculation)
        return Response(pdf, media_type="application/pdf",
                        headers={"Content-Disposition": 'attachment; filename="facade-studio-estimate.pdf"'})

    @app.get("/samples/{sample}")
    def sample_photo(sample: str):
        if sample not in ("bungalow.jpg", "two-storey.jpg", "modern-kerala.jpg",
                          "brick-rowhouse.jpg", "traditional-kerala.jpg"):
            raise HTTPException(404, "This sample could not be found.")
        file = ROOT / "sample_data" / sample
        return FileResponse(file, media_type="image/jpeg")

    distribution = ROOT / "frontend" / "dist"
    if distribution.is_dir():
        app.mount("/", StaticFiles(directory=distribution, html=True), name="web")
    else:
        @app.get("/", include_in_schema=False)
        def development_index():
            return {"app": "Facade Studio", "frontend": "Run npm run dev, or build the frontend first.", "docs": "/docs"}

    return app


app = application()
