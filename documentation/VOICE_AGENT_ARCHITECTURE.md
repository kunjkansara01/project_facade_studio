# Voice agent architecture

## Implementation plan and capability matrix

The first assistant already had browser speech, region selection, catalogue resolution, revisioned saves, undo, previews, estimates, and reports. Its anchored patterns did not tolerate introductory words such as “Now”. The implementation first adds conversational normalization, then sends unresolved requests to the local model planner. It keeps project writes in the existing execution layer and adds bounded alternatives calculated by the backend.

| Application feature | Existing service | Agent tool | Implementation status | Test status |
|---|---|---|---|---|
| Project navigation and editing | Project API | Create, list, open, rename, save, duplicate | Implemented | Core API and assistant tests |
| Photo and region editing | Photo and Regions screens | Navigate, list, select, highlight | Guided manual workflow | Browser and parser |
| Materials and design | Catalogue and project save | Apply, recolour, remove, theme | Implemented with catalogue compatibility | Parser, tool, and browser coverage |
| Measurement and rates | Project save and estimator | Net area and length, existing reference, rates, coverage and waste | Implemented | Existing engine and assistant tests |
| Budget and alternatives | Backend estimator | Compare stated budget, quote alternatives for one region, use numbered option | Implemented for measured regions | Integration fixture and unit coverage |
| Reporting | Preview, estimate and PDF APIs | Preview, estimate, breakdown, download, undo | Implemented | Core and assistant browser workflows |
| Structured model planning | Local Ollama HTTP API | Validated plan proposal | Implemented | Live CPU Qwen smoke test and mocked provider failures |
| Offline speech and automatic geometry | Browser recognition and manual editor | Speech or text, guide to editor | Browser voice retained | Mocked speech events |

```mermaid
flowchart LR
    U[Microphone or text] --> C[Bounded conversation context]
    C --> F[Fast local command rules]
    F -->|Unresolved| M[FastAPI planner]
    M --> O[Local Ollama]
    O --> V[Pydantic plan validation]
    M -->|Unavailable| F
    F --> T[Registered tools]
    V --> T
    T --> R[Resolve live region and material]
    R --> E[Execute via existing APIs]
    E --> S[Observe result and synchronize shared React state]
    S -->|Next action within limit| T
    S -->|Finished, stopped or failed| A[Text and optional spoken summary]
```

## Provider and control

Project open requests resolve locally against saved project records before any model planning. The loader is shared with the manual dashboard and loads the requested project before dispatching subsequent renovation actions. Numbered references use the last displayed project list. Prior workspace and design references use session history.

The provider uses the Ollama loopback chat endpoint. Set `FACADE_AGENT_MODEL` to an installed model, or set it to an empty string to disable model requests. The verified default is `qwen3:1.7b` with `FACADE_AGENT_GPU_LAYERS=0`. The 4B GPU configuration timed out. GPU inspection reported an RTX 5050 with 8,151 MiB total VRAM and 7,888 MiB free at inspection. The production backend uses its existing Python runtime. The model returns JSON, and Pydantic validates the proposal before the client can execute it.

Only unresolved requests go to the model. The app provides up to three recent user commands, current selection, bounded saved region labels and finish metadata. It sends no photo, polygon coordinates, project database, secrets, or raw recordings. The remote API environment credential was not used. Ollama output is a proposal validated against the schema and dispatched only through known tools. Request limits, one concurrent model call, bounded retry, cancellation before the next action, and revisioned saves protect execution. An in-flight save may finish after cancellation.

For shared deployment, move model calls to bounded inference workers, authorize every project request, and scope session context to the authenticated project. Catalogue and pricing remain separate from model inference.

[Tool reference](AGENT_TOOL_REFERENCE.md) · [User guide](AGENT_USER_GUIDE.md) · [Tests](AGENT_TEST_REPORT.md)

## Guided workflow

```mermaid
flowchart LR
    Project[Open or create project] --> Photo[User provides exterior photograph]
    Photo --> Shapes[User traces and checks regions]
    Shapes --> Finish[Choose compatible finishes or apply a theme]
    Finish --> Visual[Generate preview]
    Visual --> Measure[Calibrate or supply net dimensions]
    Measure --> Cost[Calculate and compare costs]
    Cost --> Save[Save design or variant and export PDF]
```

## Tool calls and frontend synchronization

```mermaid
sequenceDiagram
    participant P as Planner or local rules
    participant A as Registered browser tools
    participant F as Existing FastAPI services
    participant U as Shared React state
    P->>A: Propose an allowlisted intent and arguments
    A->>A: Resolve current names and validate values
    A->>F: Call saved-design or calculation service
    F-->>A: Return result or revision conflict
    A->>U: Adopt confirmed revision and update relevant screen
```

## Conversation and recovery

```mermaid
flowchart LR
    Request[Current request] --> Context[Project, selection and recent turns]
    Context --> Plan[Local rules or model proposal]
    Plan -->|Ambiguous or missing data| Clarify[Question or workflow screen]
    Plan -->|Validated| Tool[Execute one action]
    Tool -->|Success| Record[Show confirmed result and retain revision-scoped context]
    Tool -->|Failure| Stop[Report failure and keep confirmed changes]
    Record -->|Project switch| Reset[Clear conversation and invalidate previous options]
```
