# Implementation audit

Reviewed the [assignment traceability](REQUIREMENTS.md), the original problem and implementation briefs linked there, previous voice phases, current routes, SQLite persistence, client tools, model adapter, and tests. Existing historical evidence is distinguished from fresh execution below.

| Requirement | Priority | Existing implementation | Actual test result | Status | Required action |
|---|---|---|---|---|---|
| Create, rename, persist and reopen projects | Essential | Revisioned SQLite and shared workspace loader | Create, revise, reopen, and isolate variants through API and Chrome | Implemented and verified | Keep stale-write protection |
| Upload, replace and validate photos | Essential | Bounded Pillow decoding and original byte storage | JPG/PNG fixtures, invalid bytes, replacement, EXIF and resize tests passed | Implemented and verified | Retain image caps |
| Identify building parts and create regions | Essential | Manual SVG polygons with categories | Created wall, window, porch and railing in Chrome or fixtures | Implemented and verified | Guide user to Regions for missing geometry |
| Edit, delete and undo regions | Essential | Manual vertex edits and SVG region editing | Chrome renamed, dragged, removed and undid a region | Implemented and verified | Keep geometry editing manual |
| Catalogue and compatible assignment | Essential | JSON catalogue and validated project snapshots | API catalogue, incompatible assignment, browser assignment and rate-edit checks passed | Implemented and verified | Use actual known material names |
| Preview and before-and-after comparison | Essential | Mask-limited textures, PNG and slider | Pixel equality outside masks and browser slider checks passed | Implemented and verified | Retain deterministic overlay |
| Calibration and estimated areas | Essential | Photo reference, mask area, projected lengths and overrides | Known 159 sq ft geometry, overlap subtraction, browser reference and railing override passed | Implemented and verified | Direct inputs for other planes |
| Material quantity and wastage | Essential | Coverage, coats, waste and whole-item rounding | Paint, cladding, tile, panels and railing formula cases passed | Implemented and verified | Keep one authoritative engine |
| Rates, labour and cost breakdown | Essential | Shared estimator and saved rate snapshots | Rate changes, known labour and category totals, and report total parity passed | Implemented and verified | Keep rate changes revisioned |
| Variants and navigation | Essential | Variant API and shared React workspace | Chrome duplicate/switch, navigation, selection and reopen passed | Implemented and verified | Maintain common project loader |
| PDF generation and downloads | Essential | ReportLab uses the saved estimate | Two sample PDFs parsed for images and totals. Chrome downloads passed. | Implemented and verified | Retain incomplete-measurement error |
| Error handling and private project isolation | Essential | Bounded inputs, revision conflicts and loopback API | Rejected bad data, overlapping writes and stale revisions. Variants retained isolated photos/rates. | Implemented and verified | Require ownership checks before shared deployment |
| Pretrained segmentation and inpainting | Enhancement | Manual tracing and deterministic overlays are available | No integrated inference | Optional enhancement | Keep manual workflow |
| Open existing project by conversational name | Essential agent | Exact, unique partial and conservative typo resolver with shared loader | The exact reported phrase opened its saved card's workspace in Chrome | Implemented and verified | Keep name and ID tests |
| Project and design references | Essential agent | Numbered list IDs, newest saved order, prior workspace and family-scoped variant history | Resolver unit tests, browser positional reference and variant workflows | Implemented and verified | Previous references need session history |
| Text, intent extraction and entity resolution | Essential agent | Local fallback and structured Ollama proposal API | 70 client assertions include 54 wording cases, project resolution, invalid inputs and undo | Implemented and verified | Ask when candidates tie |
| Structured calls and provider recovery | Essential agent | Pydantic output validation, bounded retries and existing tool allowlist | Planner tests rejected unknown tools and ungrounded numbers. The live Qwen CPU smoke produced the expected sandstone and preview actions. Browser integration used a structured fixture. | Implemented and verified | Preserve typed fallback |
| Compound actions and project context | Essential agent | First project action resolves, then remaining validated clauses run against loaded state | Chrome opened Boston, applied ivory paint, sandstone and black metal, rendered preview, calculated costs and downloaded a PDF. The prior project retained its original assignment. | Implemented and verified | Keep action bounds and partial failure feedback |
| Region management and UI control | Essential agent | Selection and controlled workspace navigation; polygon edits remain manual | Chrome selection and finish-help tests; manual trace/edit/delete verified | Partially implemented | Manual interaction for geometry, local files and unsupported region mutations |
| Measurements, costs, preview, PDF and undo by assistant | Essential agent | Shared APIs and revision-scoped undo | Chrome verified saved rates, measurements, previews, reports and undo against project records | Implemented and verified | Preserve revisions |
| Budget suggestions | Essential agent | Backend recalculates alternatives for a selected region and stores numbered options for the revision | Chrome selected a quoted option and checked a stated budget. Whole-design optimization unavailable. | Partially implemented | Verify dimensions, then use measured alternatives |
| Voice in and out | Essential agent | Browser recognition and optional local browser synthesis | Prior simulated events only | Partially implemented | Recheck transcription paths and document physical-device gap |
| Per-user hosting | Enhancement | Loopback application and conflict protection | No ownership service | Optional enhancement | Retain local deployment |

## Bug and repair

The previous expression required the literal word “project” immediately after “open”. “Open name my exterior” therefore never reached the lookup. With no project open it hit the generic create-project guidance. The replacement parses project intents independently, resolves actual IDs from the saved list, and calls the shared workspace loader. Estimates are recomputed from saved data. Project opening preserves the assistant panel while isolating undo, numbered finish options, selected regions and model context by project.

## Demonstration

1. Open Assistant on the dashboard and say “List all projects”. Say “Open the second project” or use its name.
2. Trace a balcony if the design has no regions. Say “Show me the regions”, “Select the balcony”, and “Apply stone cladding”.
3. Enter a verified measurement or use a labeled demo measurement. Say “Show cheaper alternatives”. Use “Use the second option” when a second option exists.
4. Say “Generate the preview”, “Tell me the total renovation cost”, and “Save this design and download the report”.
5. Create another design version and switch back to demonstrate independent saved designs.

## Manual action mapping

| Workspace action | Assistant equivalent |
|---|---|
| Project cards, create, rename, save and variant chooser | Open by saved name or list position, create, rename, save, create version, switch back |
| File picker, drag-and-drop, and replacement confirmation | Navigate to Photo. The user chooses and confirms the file. |
| Draw, label, drag vertices, redraw and delete | Navigate to Regions and select a region. The user edits polygon geometry and confirms manual changes. |
| Filter catalogue, select active region, apply or clear a finish | List materials, select region, apply material, change colour, remove finish |
| Generate image and inspect comparison slider | Generate preview and open Preview. The user moves the slider. |
| Mark photo calibration points and adjust reference | Open Estimate and update a reference whose points are already saved. The user marks points. |
| Edit net area or length, rates, coverage and waste | Measurement, material rate, labour rate, coverage and wastage commands |
| Recalculate, review breakdown and compare editable budget | Calculate cost, show breakdown, compare budget and request region alternatives |
| Download saved design report | Save design and download report |

Run the repository-root command in [README](../README.md) after building the frontend. Local browser verification uses an isolated SQLite database. Physical microphone and playback remain unverified in this audit. Network load testing, automated geometry, full-design budget optimization and account ownership remain outside the verified scope.
