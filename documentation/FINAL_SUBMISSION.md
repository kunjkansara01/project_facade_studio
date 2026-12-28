# Deployment and submission

## Verification and delivery

| Deliverable | Status | Remaining evidence |
|---|---|---|
| Public HTTPS application | [Live and verified](https://facade-studio-kunj.onrender.com/) | Render Free with Neon Free PostgreSQL and a private media bucket. Original and preview checksums matched after a redeploy. |
| Public GitHub repository | [Public](https://github.com/kunjkansara01/project_facade_studio) | The hosted service builds from the public repository. |
| Drive source archive | Pending | Download the final revision from GitHub, check its contents, rename it `Kunj_Kansara_Facade_Studio_Source_Code.zip`, upload it to Drive and verify viewer download while signed out. |
| Drive demonstration | Pending | Record a narrated 5–8 minute walkthrough with a real microphone segment, upload `Kunj_Kansara_Facade_Studio_Demo.mp4` and verify viewer playback while signed out. |

The repository contains the local validation evidence below. See the [hosted setup and checks](../README.md#render-free-and-neon-free). Employer submission is pending.

## Container deployment

Build the Dockerfile from the repository root on a host running Linux containers. Deploy one replica behind an HTTPS gateway on the assigned hostname. Forward traffic to the container's `PORT` (default `8000`) and use `GET /api/health` for the health check. Configure these settings using the host's environment and secret controls.

| Setting | Value |
|---|---|
| `FACADE_PUBLIC_ORIGIN` | The exact public HTTPS origin, for example `https://facade.example.com`. |
| `FACADE_SESSION_SECRET` | A random secret with at least 32 characters. Keep it fixed across restarts. |
| `FACADE_DATA_DIR` | `/var/lib/facade` by default. Mount a fresh persistent volume with write access for container user 10001. |

Use a new data volume for the public service. Keep existing local project databases and uploads on the developer machine. The public app uses a signed browser cookie to retrieve each visitor's isolated SQLite workspace. Removing the cookie removes that browser's ability to reopen its workspace. Public mode serves the deterministic assistant and browser speech where supported. Configure host-level traffic and storage limits before widening access to a public audience.

After deployment, open the public address in a signed-out browser. Create a sample project, save and reopen it, generate the preview and estimate, and download its PDF. Restart the service and verify that the same browser still opens the saved project. Verify that a second browser sees a separate workspace. Verify microphone access through the site's HTTPS origin.

## Local verification

| Check | Result |
|---|---|
| Backend tests | 21 passed, including hosted-origin enforcement, workspace separation, cookie tampering and upload persistence after restart. |
| Frontend tests | 70 passed. |
| Vite production build | Passed. |
| Chrome browser tests | 6 passed in 1.6 minutes with an isolated database. Covered manual editing, reopen, estimate and PDF, demo fixtures, the reported name-matching regression, contextual assistant actions and mobile layout. Speech used transcript input or a test fixture. |
| Credential scan | No common credential signatures found in tracked Git history. The check was pattern based. |
| Container build | Passed on Render. The local Docker Desktop Linux engine was unavailable. |
| Public browser and physical microphone | Public browser and typed or simulated speech transcript tests ran on Render. A physical microphone remains pending. |

## Demo recording

A silent, 64-second draft from four Chrome test recordings is available locally under `data/submission/`. It uses sample imagery and typed commands. The file decoded successfully with FFmpeg. Use [the walkthrough](DEMO_WALKTHROUGH.md) to record the final version.

- **0:00–0:45** Introduce the assignment and open the dashboard.
- **0:45–1:45** Load a sample or upload a valid image. Draw, name and edit a region.
- **1:45–3:00** Assign a finish, generate a preview and move the before-and-after comparison.
- **3:00–4:15** Set a reference measurement. Show material quantities, wastage, labour and the estimate.
- **4:15–5:15** Save a design version, reopen the project and download the PDF.
- **5:15–6:30** Use the actual microphone to list projects, open one by name and perform an edit. Show the transcript, visible workspace change and spoken response. Briefly demonstrate typed fallback.
