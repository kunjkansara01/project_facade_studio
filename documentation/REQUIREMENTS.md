# Requirements traceability

The problem statement asks for editable region identification. The development guide places manual identification in the MVP and lists automated detection and pretrained segmentation as enhancements. [Problem statement](https://docs.google.com/document/d/1H6NjHyaUX4BiWN7fbtV3we86C_nwiBgFKBwJAGCcWSY/edit) · [Development guide](https://docs.google.com/document/d/1_2V6QBB7QKysHSr_9hXEF3FgcyJf0rKP2z3sLxso12k/edit)

| Requirement | Priority | Implementation | Test | Status |
|---|---|---|---|---|
| Create, rename, reopen and duplicate designs | Essential | Projects API, revisioned SQLite state and dashboard | API retrieval, cloned rates and browser rename and reopen | Verified |
| Upload, replace and preview exterior JPG/PNG | Essential | `prepare`, raw photo route, upload panel | JPG and PNG API fixtures, browser picker and drag-and-drop, replacement isolation | Verified |
| Reject corrupt, empty, unsupported, oversized or underexposed files and provide guidance | Essential | Pillow decoding, request caps, size and exposure checks, blur advisory | API rejection cases, invalid browser upload, EXIF and resize engine test | Verified |
| Identify, label, edit and remove walls, openings, balconies, pillars, parapets, gates, roof edges and railings | Essential | Normalized polygon editor and Pydantic category validation | Fixture labels, polygon guard tests, vertex drag, rename, removal and undo in browser | Verified |
| Store masks and exclude openings and overlaps | Essential | Raster ownership map persisted alongside preview, downloadable binary mask | Known opening subtraction, overlap mask test, two outside-mask pixel comparisons | Verified |
| Catalogue covers seven categories with finishes, rates and units | Essential | Seeded catalogue, category filters, cards and swatches | Catalogue API, filtering and representative pattern tests | Verified |
| Assign compatible finishes per region and replace without redrawing | Essential | Region material input snapshots and compatibility validation | Incompatible assignment rejection, browser finishes and variants | Verified |
| Preview actual house image, preserve geometry and compare variants | Essential | Shadow-retaining material blending, lossless PNG and comparison slider | Pixel equality outside assigned masks, visual inspection and browser preview | Verified |
| Estimate wall, balcony, cladding, pillar and railing measures | Essential | Net masks, planar scale, horizontal railing projection and direct net overrides | 159 sq ft known wall, manual override, and both example designs | Verified |
| Label actual, assumed and manual measurements, report missing inputs | Essential | Reference source and estimate method labels and warnings | Unit label checks, missing-measurement guard and browser calibration | Verified |
| Compute supplies with coverage, coats, waste and whole-unit rounding | Essential | Backend Decimal-based quantities for seven categories | Catalogue formula subcases and both example estimates | Verified |
| Editable material/labour rates and line, category and grand totals | Essential | Saved snapshots, authoritative engine, INR estimate screen | INR 5,000 known cost, changed-rate API and browser runs, PDF total parity | Verified |
| Download report with original, preview, measures, costs and assumptions | Essential | Saved state and one shared backend estimate passed to ReportLab | PDF parser, actual browser downloads and visual page review | Verified |
| REST API with bounded inputs and documentation | Essential | FastAPI routes, OpenAPI, Pydantic and request policy | HTTP smoke and API integration tests | Verified |
| Separate concurrent project activity and protect private data | Essential | SQLite revisions, foreign keys, local access and isolated variants | Parallel write conflict and photo and rate isolation | Partial. Local concurrent edits are verified. Shared deployment requires account ownership. |
| Usable on common screen sizes and practical connections | Essential | Responsive React UI, bounded photos and CPU-only local workflow | Desktop and narrow browser walkthroughs. No network load benchmark. | Local workflow verified |
| Architecture, workflow, docs, sample images and submission materials | Essential | README, diagrams, licensed photos and examples, QA and interview guide | [Submission checklist](SUBMISSION_CHECKLIST.md) | Verified locally |
| Automatic detection, pretrained segmentation, masked inpainting, rectification | Enhancement | Manual editor and deterministic renderer are the current implementations | Documented model evaluation | Optional |
| Hosted deployment and authenticated user accounts | Enhancement | Proposed ownership model in production architecture | Design review | Optional |
| Action-taking voice and text assistant | Additional phase | Browser recognition, validated command registry and existing project services | Parser and executor unit tests, saved-state and report walkthrough, simulated recognition and failure recovery | Verified with typed commands and simulated speech events |

See the [continuation audit](IMPLEMENTATION_AUDIT.md) for project-opening regression results and the remaining capability gaps.
