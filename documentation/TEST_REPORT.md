# Test report

The continuation audit reran 20 backend tests, 70 frontend tests and six Chrome walkthroughs. See the [current matrix and demonstration](IMPLEMENTATION_AUDIT.md) for the reopened-project and cross-project regression coverage.

Run on Windows with Python 3.12.10, FastAPI 0.165.1, Pillow 13.0.0, NumPy 2.5.5, ReportLab 4.5.1, Node.js 24.14.1, and Vite 7.3.8. The RTX 5050 Laptop GPU was detected. Application tests used the CPU workflow.

| Suite | Result | Coverage |
|---|---|---|
| Backend engine and API | 16 tests passed, including two real-photo subcases | Polygon bounds and crossings, 159 sq ft net wall, overlap priority, calibration, railing projection, overrides, paint and tile formulas, rates, supplies and labour, upload validation, original byte preservation, revision conflicts, variants, reports |
| Frontend unit tests | 11 tests passed | Coordinate normalization, material snapshot inputs, dirty-state detection, intent parsing, compound ordering, validation, save and undo history, failed API calls, and missing measurements |
| Playwright browser suite | 4 tests passed in Google Chrome | Two core renovation walkthroughs and two assistant walkthroughs. Verified typed commands, region selection, confirmed saves, rate changes, estimate and preview refresh, undo, variants, PDF download, ambiguity, invalid inputs, live transcript UI, simulated microphone errors, and project context reset. |
| Production build and HTTP smoke | Passed | React compiled successfully. Uvicorn served the dashboard, health endpoint, and local OpenAPI schema. |

The first API run exposed an argument-order error in the estimate endpoint. It was fixed and the full suite was rerun. Early Playwright runs exposed an imprecise select locator and a Windows loopback port collision. The locator now uses its accessible combobox role. The test port is configurable.

During assistant regression testing, one mobile rerun exceeded the five-second UI expectation while loading the larger two-storey sample. The test now waits for the upload response, checks its HTTP status, and then verifies the visible validation message.

## Example renovation scenarios

| Sample | Workflow and checks | Saved result |
|---|---|---|
| California bungalow | Original JPG, masked paint and cladding, gable window exclusion, assumed door-width calibration, preview outside-mask pixel equality, saved design, and parsed PDF | INR 9,041.04. [Estimate JSON](../sample_data/examples/bungalow/estimate.json) · [Preview](../sample_data/examples/bungalow/preview.png) · [PDF](../sample_data/examples/bungalow/report.pdf) |
| Two-storey residence | PNG encoding of the licensed photo, painted upper wall, tile fascia, two pillars, glass railing with manual running footage, opening exclusions, preview outside-mask pixel equality, saved design and parsed PDF | INR 53,856.23. [Estimate JSON](../sample_data/examples/two-storey/estimate.json) · [Preview](../sample_data/examples/two-storey/preview.png) · [PDF](../sample_data/examples/two-storey/report.pdf) |

Both PDFs were parsed for the expected project name, images, matching grand total and assumptions. The one-page bungalow report and both pages of the two-storey report were rendered with Poppler and visually checked. The sample rate and dimension inputs are illustrative.

## Voice assistant verification

Assistant tests used real local project API requests and a temporary SQLite database. Speech recognition events were injected to check permission denial, service failure, silence, incomplete transcripts, and final transcript execution. That test mode uses neither a physical microphone nor a transcription provider. Spoken playback requires a local English voice and was outside the automated audio verification. [Voice assistant](VOICE_ASSISTANT.md)

## Reproduce

Use the installation commands in [README](../README.md), then install backend test dependencies.

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s backend -t backend -v
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

For browser coverage using installed Google Chrome on Windows:

```powershell
$env:FACADE_TEST_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
$env:FACADE_BROWSER = 'chrome'
npm.cmd --prefix frontend run test:e2e -- --reporter=line
```

On macOS or Linux, use `export FACADE_TEST_PYTHON="$PWD/.venv/bin/python"`. To use Playwright's Chromium, install it with `npx playwright install chromium` from `frontend/` and leave `FACADE_BROWSER` unset. Set `FACADE_TEST_PORT` to a free local port if 8765 is occupied. The browser suite normally launches its own backend with an isolated temporary SQLite database. If Windows blocks Playwright from stopping its child process, launch a dedicated test backend on the selected port with a separate `FACADE_DATA_DIR` and set `FACADE_TEST_EXTERNAL=1` for Playwright. To refresh screenshots, point `FACADE_CAPTURE` at the desired absolute directory before running the browser suite.

To regenerate the example output files, set `FACADE_EXPORT_EXAMPLES=1` and rerun the backend tests. Those fixtures use the two licensed photos shipped with the repository. API tests create separate temporary databases.
