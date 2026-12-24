# Architecture

## System

```mermaid
flowchart LR
    UI[React workspace] <-->|Same-origin HTTP| API[FastAPI routes]
    API --> Geometry[Normalized polygon rasterizer]
    API --> Images[Pillow and NumPy preview]
    API --> Estimate[Measurement and cost engine]
    API --> PDF[ReportLab PDF]
    API --> Store[SQLite store]
    API --> Catalogue[JSON catalogue defaults]
    Geometry --> Images
    Geometry --> Estimate
    Estimate --> PDF
    Store --> PDF
```

FastAPI serves the production UI and owns validation and calculations. Project edits include a revision number. SQLite WAL and short transactions support concurrent reads and ordered writes on one installation. Material snapshots and the immutable original image make a saved project reproducible.

## User workflow

```mermaid
flowchart LR
    A[Create or reopen project] --> B[Upload and validate photo]
    B --> C[Trace and correct regions]
    C --> D[Assign finishes]
    D --> E[Compare preview]
    E --> F[Calibrate or enter net dimensions]
    F --> G[Review quantities and costs]
    G --> H[Download PDF]
    E --> I[Save design variant]
    I --> D
```

## Data relationships

```mermaid
erDiagram
    IMAGES o|--o{ PROJECTS : supplies
    PROJECTS o|--o{ PROJECTS : has_variants
    PROJECTS ||--o| OUTPUTS : caches
    IMAGES {
        text id PK
        blob original
        blob processed
        text metadata
    }
    PROJECTS {
        text id PK
        text image_id FK
        text variant_of FK
        text name
        int revision
        text design_json
        text snapshots_json
        text created_at
        text updated_at
    }
    OUTPUTS {
        text project_id PK, FK
        int revision
        blob preview
        blob owners
    }
```

Design JSON stores regions and reference data. Region UUIDs key their finish snapshots. The preview and packed owner map persist with the revision. A nonvisual update carries the cached output forward. Boundary, category or assignment changes invalidate it. Cloned variants share immutable image records and hold independent editable designs. Estimates and PDFs compute from the current saved project state.

## Image processing

```mermaid
flowchart LR
    JPG[Raw JPG or PNG] --> Check[Size, format, resolution and quality checks]
    Check --> Original[Store original bytes]
    Check --> Working[Orient, resize and store working PNG]
    Working --> Blend[Blend shaded finishes inside masks]
    Polygons[Confirmed normalized polygons] --> Scan[Rasterize ordered surface ownership]
    Scan --> Holes[Apply opening exclusions]
    Holes --> Blend
    Blend --> Preview[Save PNG at working dimensions]
```

## Measurement and estimation

```mermaid
flowchart LR
    Points[Two pixel points and feet] --> Scale[Feet per pixel]
    Owners[Owner map after exclusions] --> Geometry[Net pixel area or visible horizontal span]
    Scale --> Geometry
    Geometry --> Net[Net installation measure]
    Override[Manual net override] --> Net
    Net --> Supply[Coverage, coats, waste and unit rounding]
    Net --> Labour[Installed measure times labour rate]
    Supply --> Material[Required quantity times material rate]
    Labour --> Cost[Decimal line costs, category totals and grand total]
    Material --> Cost
    Cost --> UI[Estimate screen]
    Cost --> Report[PDF report]
```

## API request and response

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as FastAPI
    participant S as SQLite
    participant E as Estimate service
    B->>A: PUT saved project and input revision
    A->>A: Validate shapes and resolve material snapshots
    A->>S: Atomic update if revision matches
    alt Save succeeds
        S-->>A: New revision and saved state
        A-->>B: JSON project
        B->>A: POST estimate or GET report
        A->>S: Read saved design
        A->>E: Calculate from server-side state
        E-->>A: Measured quantities and costs
        A-->>B: JSON estimate or PDF
    else Revision is stale
        A-->>B: HTTP 409 with reopen message
    end
```

## Voice command layer

The [voice assistant architecture](VOICE_ASSISTANT.md#architecture-and-state) describes the optional browser input layer over the same FastAPI project, preview, estimate, and report routes.

Project cards and voice commands share a workspace loader. It reads the saved project, restores its image and preview links, and recalculates the estimate from saved measurements and finish snapshots.

## Optional segmentation design

```mermaid
flowchart LR
    Image[Working photo and user prompt] --> Worker[Proposed pretrained mask worker]
    Worker --> Candidate[Candidate outline]
    Candidate --> Review[User labels and corrects outline]
    Editor[Current manual editor] --> Review
    Review --> Saved[Validated region state]
    Worker -->|Timeout or unavailable| Editor
```

The deployed prototype uses the manual editor path. Model choice and local-runtime evaluation are documented in [Limitations](LIMITATIONS.md).

## Future production architecture

```mermaid
flowchart LR
    Client[Authenticated frontend] --> LB[HTTPS load balancer]
    LB --> APIs[FastAPI instances with ownership checks]
    APIs --> PG[PostgreSQL]
    APIs --> Storage[Private object storage]
    APIs --> Queue[Bounded job queue]
    Queue --> GPU[GPU model workers]
    GPU --> Storage
```

Add accounts and ownership before accepting remote private uploads. PostgreSQL becomes useful when instances must share state or write contention grows. Object storage helps when media needs independent replication, retention, access controls or worker access. A job queue keeps long inference off request workers and provides cancellation, retries and concurrency limits.
