# Limitations

## Photographs and previews

- Quality validation checks decodability, dimensions, brightness and high-frequency detail. The blur warning is heuristic. The system does not classify the uploaded scene as a house.
- The working image is EXIF-oriented and downscaled as needed. The preview uses the working dimensions. The initial bytes are stored separately. Colour and texture blending preserves some shading, but texture scale, grout, reflectivity and perspective are conceptual.
- The manual editor supports simple 3–64 vertex polygons and up to 48 regions. Split disconnected shapes. Draw foreground surfaces after background surfaces so they win overlaps. Windows and doors always act as exclusions.
- The editor requires pointer input for drawing and dragging photo vertices. Other form and workflow controls are keyboard accessible. Dedicated zoom, pan, vertex insertion and cross-session undo are future improvements.

## Measurements and estimate

- One photo cannot establish scale on multiple planes or recover depth. The photo reference gives one planar approximation. The optional manual override is a user-supplied net value.
- Automatic railing length is horizontal visible projection. For turns, slopes, or gaps, enter the surveyed running length. For pillars with hidden faces, use the measured exposed perimeter times height.
- Measurements can be pending. The report includes available priced lines and identifies missing assigned measurements. The total represents priced lines only.
- The sample figures are advisory INR rates. Tax, transport, scaffolding, contingency, local fees and site conditions are excluded. Whole items are rounded up per region, so the totals do not model offcut sharing.

## Prototype operation

- English voice commands use browser-provided recognition where available. The browser may require a network speech service. Text commands work independently of speech recognition. Browser regression tests use simulated recognition events. [Voice assistant limits and privacy](VOICE_ASSISTANT.md#speech-recognition-and-privacy)

- Data is local to one installation. Users on the same machine share the application's project list. Revision checks protect against stale saves, and variants isolate editable project state. Public or shared deployment requires accounts and resource ownership checks.
- Project deletion and obsolete-original cleanup are outside the prototype. Replacing a photo clears its design while immutable source bytes remain in local SQLite.
- Direct report downloads are generated from the saved project revision. Preview and owner maps are cached. Downloaded PDFs and estimates can be retained independently outside the app.

## Pretrained model evaluation

MobileSAM uses a lightweight SAM image encoder and exposes prompted image masks through a predictor. The official repository lists Apache 2.0 code licensing and identifies the `mobile_sam.pt` checkpoint. Pair it with manual labeling and allow the entire workflow without inference. [MobileSAM upstream repository](https://github.com/ChaoningZhang/MobileSAM)

SAM 2.1 Hiera Tiny is another candidate for point- or box-prompted segmentation. The upstream project publishes the `sam2.1_hiera_tiny.pt` checkpoint under Apache 2.0 and recommends WSL for Windows setup. Evaluate mask quality on narrow architectural edges and occlusions before integrating it. [SAM 2 upstream repository](https://github.com/facebookresearch/sam2)

The host exposes an RTX 5050 Laptop GPU with 8,151 MiB and a driver-reported CUDA API level of 13.1. No PyTorch inference run, VRAM measurement, or model timings were collected. Pretrained segmentation and masked inpainting are optional. No model dependencies, weights, or network calls are part of the project workflow. A future integration should load trusted weights lazily, run with inference mode and a per-job deadline, and let the user correct or discard every suggestion.
