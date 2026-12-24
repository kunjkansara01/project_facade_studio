# Interview guide

## Autonomous assistant questions

- **How do voice and manual project opening stay consistent?** Name resolution produces a saved project ID and both entry points call the same workspace loader. An open-then-edit request passes the loaded project into the remaining actions. Numbered references use the order the assistant displayed.

- **How does the model change a project?** It proposes a bounded plan. Pydantic validates the intent and fields, the browser resolves project entities, and the existing revisioned API performs the write.
- **What happens if the local model is down?** Known commands use the deterministic fast path. Unresolved requests remain in the assistant with a fallback message.
- **How is a cheaper alternative priced?** The server substitutes each compatible finish for the selected measured region and calls the existing estimator. The result is scoped to the current revision.
- **What did you verify about the model?** I inspected the installed models and GPU. The 4B GPU request timed out. The CPU-based 1.7B model produced a validated proposal in a live smoke test, and the browser suite exercised injected proposals against the existing services.

## 30-second introduction

Facade Studio helps homeowners try exterior finishes on a photo and prepare a renovation budget. I trace the surfaces, assign materials, compare a conceptual preview, and calibrate the photo or enter measured dimensions. The app uses the same backend calculations for the estimate and PDF, and saves the design so I can revise it later.

## Two-minute explanation

I built a React interface and a FastAPI backend. A photo goes through format, size and quality checks before Pillow creates an oriented working copy. The original bytes are preserved. I draw one polygon per surface and label openings separately. The backend rasterizes the polygons so a visible pixel has one owner, with windows and doors excluded from material application.

The preview applies each finish only within its mask and uses the photo's local shading to retain surface detail. For the estimate, I mark two points across a known distance. The ratio of real feet to pixel distance gives a scale for approximately coplanar surfaces. If the reference is unsuitable, I enter a direct net area or running length. The calculation uses coverage, coats and wastage to determine supplies. Labour uses the installed area or length. Rates are saved with the project so changes to the catalogue do not alter earlier designs.

I can save a variant and open both versions later. The PDF shows the same estimate, both images, and the assumptions. The prototype runs locally and uses manually traced regions. Prompted segmentation is a future enhancement.

## Five-minute technical walkthrough

1. **0:00–0:45** Show the React workflow, request client, Uvicorn entry point, and Swagger schema. Explain that the same-origin build serves private working images from the local backend.
2. **0:45–1:35** Open the upload and validation layers. Explain bounded streaming, true file verification, EXIF orientation and why a blur score can only warn about quality.
3. **1:35–2:30** Show normalized polygon validation and the scanline rasterizer. Explain edge checks, precedence and the shared pixel-owner array. Compare the original and finished images.
4. **2:30–3:30** Walk from the reference distance to area and running length. Work through 500 sq ft, two coats, 100 sq ft/L and 10% waste. Separate supply quantities from labour.
5. **3:30–4:25** Show SQLite image records, revisions and snapshots. Explain how two tabs can safely read and how a stale write results in HTTP 409. Show a separate variant.
6. **4:25–5:00** Show the tests and downloaded report. Explain the single-photo limitation, local-user security model, and the path toward pretrained segmentation and a shared deployment.

## Questions and answers

| # | Interview question | Suggested answer |
|---|---|---|
| 1 | What problem does this solve? | It connects finish selection to a preview and an explainable budget for a homeowner's existing facade. |
| 2 | What did you include in the MVP? | Upload, manual polygons, catalogue assignments, masked preview, calibration, estimates, project saves, variants, and PDF. |
| 3 | Why React? | The workflow shares project state across photo, editor, catalogue and estimation screens. Components keep each surface focused. |
| 4 | Why Vite? | It provides development builds and a small production bundle that FastAPI can serve directly. |
| 5 | Why use SVG for polygon input? | SVG exposes editable coordinates and visible handles at any display size. Raster mask processing stays in Python. |
| 6 | Why FastAPI? | Typed request contracts, OpenAPI and simple route handlers keep the browser-to-Python boundary clear. |
| 7 | Why NumPy and Pillow? | Pillow handles decoding and export. NumPy handles mask ownership, luminance and texture operations. |
| 8 | Why SQLite? | It runs inside the process and supports transactions, foreign keys and concurrent readers on one installation. |
| 9 | Where is business logic? | The backend modules own geometry, image processing and estimation. The frontend collects inputs and displays results. |
| 10 | How do you verify a file type? | Read the bytes with Pillow restricted to JPEG and PNG, verify the file, then reopen and decode it. |
| 11 | How do you handle large images? | Cap input bytes and decoded pixels, then preserve aspect ratio while reducing the processing edge. |
| 12 | What does the blur check establish? | A Laplacian variance below a threshold produces an advisory. It only measures local detail. |
| 13 | Why retain separate photo versions? | The saved upload preserves the original bytes. Processing can normalize, resize, and generate a separate preview safely. |
| 14 | What is a normalized coordinate? | Each image axis is measured from 0 to 1. The points survive UI resizing and map to processed pixels on the server. |
| 15 | How do you detect bad polygons? | Check point count, bounds, distinctness, area, and crossing non-adjacent edges. |
| 16 | How does rasterization work? | Intersect each pixel-centre scanline with polygon edges, sort crossings and fill alternating spans. |
| 17 | What happens when regions overlap? | A later visible region wins the intersecting pixels. The displaced region receives an estimate warning. |
| 18 | How do you avoid painting windows? | Window and door masks are drawn after surfaces and are ineligible for material assignments. |
| 19 | Is the pixel count exact? | It is exact for the rasterized shape at processing resolution. Small details and tracing accuracy limit real-world usefulness. |
| 20 | How do you avoid modifying the background? | Blend into a copy only at pixels owned by an assigned region, then export lossless PNG. |
| 21 | How does the shading work? | Adjust finish brightness using local photo luminance relative to the region median, then blend at bounded opacity. |
| 22 | How do textures differ? | Deterministic stone stagger, tile grout, panel battens, grain and railing patterns alter the local colour. |
| 23 | Why keep manual selection? | The homeowner can correct missed edges, label regions and finish the workflow without hardware or model availability. |
| 24 | How would prompted segmentation work? | Feed a point or box to a pretrained model. Polygonize a candidate mask, then have the user confirm and label it. |
| 25 | What if segmentation is wrong? | Reject the proposal or adjust its boundary before applying materials. The validated manual mask remains authoritative. |
| 26 | What if the GPU runs out of memory? | A future worker would release the failed inference, report the error, and leave the user in the manual editor. |
| 27 | What if model inference is slow? | Run it as a bounded job with progress and a deadline. Let the user continue manually while it is pending. |
| 28 | What limits can you claim on this GPU? | The driver exposes 8,151 MiB. Model compatibility, memory consumption and inference timing require a measured run. |
| 29 | How do you compute photo scale? | Divide a known or assumed distance in feet by the pixel distance between its endpoints. |
| 30 | Why square the scale for area? | Width and height each multiply by feet per pixel, giving square feet per pixel squared. |
| 31 | What if the reference is wrong? | Correct the reference or enter net measurements. Area error follows the square of a scale error. |
| 32 | Does the same reference work on every face? | It approximates one plane. Angled or different-depth surfaces need direct net dimensions or future rectification. |
| 33 | How do you calculate area for a pillar? | The visible mask gives a projected estimate. An override can use measured exposed perimeter times height. |
| 34 | How do you measure railings? | The photo estimate uses horizontal span. For turns and slopes, use the surveyed net running feet. |
| 35 | How do you calculate paint? | Divide net area times coats by coverage per litre and apply the wastage multiplier. |
| 36 | Why round tiles up? | Tiles are purchased as whole units. Apply wastage first, then take the ceiling. |
| 37 | Is wastage billed as labour? | Labour uses actual net installation area or length. Wastage increases purchased quantities. |
| 38 | How are rates updated without changing older designs? | A region stores a snapshot on assignment. Editable inputs affect only that project or variant. |
| 39 | Why use Decimal for prices? | It gives explicit half-up currency rounding. Category and overall totals add the rounded line costs. |
| 40 | How would you investigate mismatched UI and PDF costs? | Check the saved project revision, line inputs, measure units and rates. Both outputs call the same calculation module. |
| 41 | How do you handle simultaneous edits? | Write only if the stored revision still matches the caller's revision. A stale tab receives 409 and can reopen. |
| 42 | How do you generate the PDF? | ReportLab lays out both photos, repeating table headers, costs and limitations from a saved project snapshot. |
| 43 | What safeguards protect private uploads? | Loopback access, origin and host restrictions, request limits, UUIDs and ignored SQLite data. Add accounts and ownership before sharing. |
| 44 | What happens after an API failure? | Display a readable error and preserve the last saved design. Revision failures require reopening before saving again. |
| 45 | When would you migrate to PostgreSQL? | When multiple application instances or concurrent write volume need a shared transactional database. Keep the service layer. |
| 46 | When would you move files out of SQLite? | When photo volume, independent retention, or worker access makes private object storage more practical. |
| 47 | How would you test scale? | Use representative images and concurrency, measuring latency, memory, database contention, and job retries. This prototype has functional QA. |
| 48 | What would you improve first? | Add robust measurement correction or prompted masks when user testing identifies the bigger source of rework. |
