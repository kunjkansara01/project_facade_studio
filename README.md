# Facade Studio

Facade Studio helps homeowners compare exterior finishes on a house photo and turn a design into an itemized material and labour estimate. It is a prototype for the E2M Solutions AI Engineer Intern assignment.

[Open the hosted demo](https://facade-studio-kunj.onrender.com/)

[Assignment requirements](documentation/REQUIREMENTS.md) · [Architecture and diagrams](documentation/ARCHITECTURE.md) · [Test report](documentation/TEST_REPORT.md) · [Demo script](documentation/DEMO_WALKTHROUGH.md) · [Deployment and submission checks](documentation/FINAL_SUBMISSION.md)

![Facade Studio dashboard](documentation/screenshots/dashboard.png)

## Run locally

Use Python 3.12 and Node.js 20.19+ or 22.12+. Windows testing used Python 3.12.10 and Node.js 24.14.1. Dependency installation needs network access. Once installed, the project workflow runs locally on the CPU.

### Windows PowerShell

Run these commands from the repository root.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### macOS and Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Open [Facade Studio](http://127.0.0.1:8000). FastAPI serves the built frontend and its own API on the same origin. For frontend development, start the backend on port 8000 and run `npm --prefix frontend run dev`. The Vite UI at [127.0.0.1:5173](http://127.0.0.1:5173) proxies the API and sample photos to FastAPI.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `FACADE_DATA_DIR` | `data` | SQLite directory, relative to the repository root or an absolute path |
| `FACADE_MAX_UPLOAD_MB` | `15` | Maximum raw photo body size in MiB |

Set the variables in the shell or copy `.env.example` to `.env` and add `--env-file .env` to the Uvicorn command. The built application works with default settings.

## Use the application

1. Create a project or select a sample home. Drop a JPG or PNG onto the upload area or browse for a local file.
2. In **Regions**, draw a polygon by clicking around a visible surface. Confirm it, then select it to rename it, drag a vertex, redraw, or remove it. Use **Undo** to recover a recent edit. Mark window and door polygons as openings.
3. In **Materials**, select a region, filter compatible finishes, and apply one. Select another region for a different finish.
4. In **Preview**, generate the conceptual image and drag the divider. **Save design variant** copies the saved region, reference, and rate state into a separate project.
5. In **Estimate**, set two photo points and enter their actual or assumed distance. Open a region row to enter its net area or length directly, or to edit rates, coverage, coats, and wastage. Recalculate and review pending measurements before reporting.
6. Use **Save project** or continue through the workflow. Return to **Projects** to reopen a design. Use **Report** to download the selected project as a PDF.

### Facade Voice Assistant

Open a project and select **Assistant**. Type “List regions” or select **Start listening** to speak an English command. Try “Select the main wall”, “Change it to beige”, then “Calculate the total cost”. The assistant uses the same project and estimator as the manual controls. [Command list, privacy details and setup](documentation/VOICE_ASSISTANT.md)

The assistant handles conversational phrasing, project commands, themes and measured budget alternatives. Unresolved requests can use an installed local Ollama model. [Agent user guide](documentation/AGENT_USER_GUIDE.md) · [Architecture and configuration](documentation/VOICE_AGENT_ARCHITECTURE.md) · [Verification](documentation/AGENT_TEST_REPORT.md)

Say “List all projects” followed by “Open the second project”, or say “Open” followed by a saved name. You can follow an open command with renovation actions in the same request. [Implementation audit and demo sequence](documentation/IMPLEMENTATION_AUDIT.md)

![Actual region editor screenshot](documentation/screenshots/regions.png)

![Actual before-and-after comparison](documentation/screenshots/preview.png)

## Stack and structure

| Location | Role |
|---|---|
| `frontend/` | React and Vite screens, normalized SVG region editor, comparison slider, and API client |
| `backend/app/main.py` | FastAPI REST endpoints, body limits and error handling |
| `backend/app/schemas.py` | Pydantic validation for shapes, rates, references and project inputs |
| `backend/app/geometry.py`, `images.py` | Scanline masks, Pillow photo processing and NumPy shading and textures |
| `backend/app/estimate.py`, `report.py` | Measurement, Decimal costing, and a ReportLab PDF from the same estimate |
| `backend/app/database.py` | SQLite WAL persistence and optimistic revision checks |
| `backend/app/catalogue.json` | Editable finish catalogue defaults |
| `backend/tests/`, `frontend/tests/` | Engine, API, and browser regression suites |
| `sample_data/` | Licensed photos, measured fixtures, previews and PDFs |
| `documentation/` | Architecture, traceability, test results and interview material |

## Preview and measurement

Pillow checks the true file format, decodes the photo, normalizes EXIF orientation, tests size and exposure, and bounds the working image to 1,440 pixels on its long edge. A small NumPy Laplacian estimates blur and gives a quality warning. SQLite keeps the original bytes separately from the normalized working image.

The user traces regions manually. A scanline algorithm samples pixel centres inside each polygon. A pixel belongs to at most one visible region. Window and door openings take priority, followed by later drawn surfaces on overlaps. The resulting label map provides a binary mask for each region. Pillow and NumPy apply the finish inside its mask, using local luminance to retain shading and a reduced blend near edges. The lossless PNG preserves every working-image pixel outside the assigned masks.

Calibration uses **ft per pixel = reference feet ÷ pixel distance**. **Area = net mask pixel count × scale²**. Railing length uses the visible horizontal projection in pixels × scale. Enter the actual net measurement for hidden faces, angled or turning railings, and surfaces on another plane. For a measured pillar, enter exposed perimeter × height. The estimate labels direct, actual-reference, and assumed-reference measurements separately.

## Quantities and costs

- **Base quantity** = net measure × coats ÷ coverage. Coverage is area per litre, area per piece, or installed measure per supply unit.
- **Required quantity** = base quantity × (1 + waste % ÷ 100). Round whole tiles and panels up. Paint, cladding, and running feet retain fractional quantities.
- **Material cost** = required quantity × material rate. **Labour cost** = net installed area or length × labour rate.
- Costs round per line to two decimals. Category and grand totals sum the rounded costs. Rates are illustrative INR values and exclude taxes, scaffolding, transportation, contingency, and site-specific costs.

A 500 sq ft wall with two coats, 100 sq ft/L coverage and 10% waste requires 11 L. At INR 350/L and INR 20/sq ft labour, the material cost is INR 3,850 and the labour cost is INR 10,000. The estimate and PDF use the same backend calculation.

## Data and API

SQLite stores immutable photo records, projects with saved normalized state and material snapshots, and revision-linked preview outputs. Variants share the image record and have separate project IDs and mutable state. The composite revision check protects concurrent writes. Estimates are reproducible from the saved snapshot and calculated when requested.

Open [Swagger UI](http://127.0.0.1:8000/docs) or the [OpenAPI schema](http://127.0.0.1:8000/openapi.json). Swagger's frontend assets use a CDN. The JSON schema and project workflow are served locally.

| Method and route | Purpose |
|---|---|
| `GET /api/health` | Application readiness |
| `GET /api/materials` | Material catalogue |
| `GET /api/projects`, `POST /api/projects` | List or create projects |
| `GET /api/projects/{id}`, `PUT /api/projects/{id}` | Read or save revisioned project state |
| `POST /api/projects/{id}/variants` | Duplicate a design |
| `GET /api/projects/{id}/image` | Working photo, or original with `?original=true` |
| `POST /api/projects/{id}/image?revision=...` | Send raw JPG or PNG bytes |
| `GET /api/projects/{id}/regions/{region_id}/mask` | One region's binary PNG mask |
| `GET /api/projects/{id}/preview`, `POST /api/projects/{id}/preview` | Retrieve or render the saved design |
| `POST /api/projects/{id}/estimate` | Calculate measurements, quantities and costs |
| `GET /api/projects/{id}/report` | Download an itemized PDF |

See [Testing](documentation/TEST_REPORT.md) for test commands and the actual results. The reference examples are [bungalow report](sample_data/examples/bungalow/report.pdf) and [two-storey report](sample_data/examples/two-storey/report.pdf). [Photo credits and licenses](sample_data/ATTRIBUTION.md).

## Local security and growth

Run on loopback. This local workspace has no account login or project ownership controls. The API validates inputs and image sizes, uses bound SQL values and UUIDs, rejects remote origins on writes, applies no-store response headers, and keeps working data out of Git. For a shared deployment, add authentication and per-project authorization first. Move to PostgreSQL when concurrent writes or deployment across instances warrants it. Move media to private object storage when files need independent lifecycle management. Move compute-heavy model jobs to a bounded worker queue if model inference is added.

The MVP uses manual regions and deterministic previews. Pretrained segmentation, masked inpainting, perspective correction, and hosted deployment are future enhancements. See the [limitations](documentation/LIMITATIONS.md) for measurement, preview, and runtime assumptions.

## Render Free and Neon Free

The hosted Docker service can store project metadata in PostgreSQL and originals, normalized photos, previews and region masks in a private S3-compatible bucket. The same API uses SQLite for local projects. A signed browser cookie identifies each hosted workspace across service restarts. A fresh browser gets a separate workspace.

Set `FACADE_DATABASE_URL` to a Neon PostgreSQL connection string for the dedicated project owner. The app requires verified TLS, creates a NOLOGIN runtime role at startup and switches to that role for workspace queries. PostgreSQL row policies scope each query to the signed workspace. Set `FACADE_S3_ENDPOINT`, `FACADE_S3_REGION`, `FACADE_S3_BUCKET`, `FACADE_S3_ACCESS_KEY` and `FACADE_S3_SECRET_KEY` for a private bucket and scoped S3 credential. Set a stable, random `FACADE_SESSION_SECRET` in Render's secret environment. Render supplies `RENDER_EXTERNAL_URL` and `PORT`. Choose Docker and Free, leave persistent disks disabled and set the health check to `/api/health`.

New hosted data starts in an empty workspace. Only explicitly selected, cleared-for-publication demo projects should be copied from a local installation. Photos and reports require the same workspace cookie as project data. The hosted assistant uses its deterministic planner and compatible browser speech features. The [live HTTPS service](https://facade-studio-kunj.onrender.com/) runs the Docker app on Render Free in Ohio. PostgreSQL and the private media bucket run in the same region on Neon Free. The service reopened a saved sample project after a redeploy, and the original and preview matched their pre-deploy SHA-256 checksums. A fresh browser starts with an empty workspace.

Render may take about a minute to start after 15 minutes of inactivity. Render and Neon suspend or limit free resources when applicable quotas are reached. The workspace cookie lasts seven days, so use the same browser to revisit saved projects during that period. Local SQLite workspaces and user photos were kept local.

Render Free provides 512 MB and 0.1 CPU. The Windows benchmark used 184 MiB peak RSS and 4.53 CPU seconds for two full fixture workflows. Peak RSS reached 421 MiB after preparing a synthetic 36 MP PNG. The hosted path serializes image-heavy requests, and preprocessing resizes before applying EXIF orientation. Windows RSS is a baseline rather than a measurement from the hosted Linux container. A live 36 MP PNG upload on Render Free also completed and returned its original byte-for-byte.
