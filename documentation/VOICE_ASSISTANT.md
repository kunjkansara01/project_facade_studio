# Facade Voice Assistant

Open a project, then choose **Assistant** in the top bar. Type a command and select **Send**, or choose **Start listening** and speak in English. Use **Stop listening** to end the capture. A completed transcription runs as a command. If recognition returns only part of your speech, review the text before sending it. Spoken replies are off by default and can be enabled where a local English system voice is available.

A typical sequence is “Select the main wall”, “Change it to beige”, and “Calculate the total cost”. Trace the regions before using region commands. In Estimate, either mark and save the two calibration points or enter a net measurement for each finished region.

## Supported commands

| Tool | Example | Behaviour |
|---|---|---|
| `list_regions` | List regions | Lists the current project's region names. |
| `select_region` | Select the main wall | Selects an existing region and opens Regions. |
| `list_materials` | List materials for paint | Lists catalogue names, optionally filtered by category. |
| `apply_material` | Apply stone cladding to the balcony | Matches a compatible finish and saves the assignment. |
| `change_color` | Change it to beige | Uses the selected region and a compatible colour in the catalogue. Use “Paint the main wall white” to explicitly switch to paint. |
| `set_measurement` | Set area for Main wall to 100 square feet | Saves a net area. For a railing, say “Set length for Balcony railing to 12 running feet”. |
| `set_reference_measurement` | Set reference distance to 3 feet | Updates the existing reference. Mark and apply its two points first in Estimate. It retains the actual or assumed label. |
| `update_material_rate` | Set paint rate to 400 rupees | Uses the selected matching finish or a unique matching region. Name a region if several qualify. |
| `update_labour_rate` | Set labour rate for Balcony to 60 rupees | Saves the INR rate per installed area or length. |
| `update_wastage` | Set wastage for Balcony to 10 percent | Saves a value from 0 to 100 percent. |
| `generate_preview` | Generate a preview | Renders the saved finish assignments and opens Preview. |
| `calculate_estimate` | Calculate the total cost | Uses the backend estimator and identifies pending measurements. |
| `get_cost_breakdown` | Show the cost breakdown | Shows category totals and their material and labour costs. |
| `save_design` | Save this design / Save design as Tropical study | Saves the current design or creates a separately named variant. An existing name is rejected in the assistant. |
| `undo_last_action` | Undo my last change | Reverts the latest assistant design edit in this session and revision chain. |
| `download_report` | Download the report | Downloads the current project PDF when it has a priced region. |

The assistant accepts up to six clauses in 500 characters. For example, “Paint the main walls white, add stone cladding to the balcony and calculate the total cost.” It applies the two finishes in order, refreshes the preview, then calculates the estimate. A validation failure is reported alongside any successful clauses. A server failure interrupts the remaining clauses.

## Architecture and state

```mermaid
flowchart LR
    Input[Typed text or final browser transcript] --> Parse[English command patterns]
    Parse --> Action[Structured action]
    Action --> Resolve[Resolve project region and catalogue material]
    Resolve --> Validate[Intent and parameter validation]
    Validate --> Execute[Registered application operation]
    Execute --> API[Existing FastAPI routes and Pydantic validation]
    API --> SQLite[Project state and revision]
    API --> Engine[Preview, estimate and PDF services]
    API --> Sync[Update shared React state]
    Sync --> Reply[Text feedback and optional spoken reply]
```

`frontend/src/VoiceAssistant.jsx` handles speech events and the conversation panel. `agent.js` extracts an intent and its fields with anchored patterns, resolves names against the active project and catalogue, and validates amounts, measurement basis and material compatibility. `agentExecution.js` executes only registered operations through the app's ordinary API client. The existing project-save request remains the authoritative Pydantic and revision validation layer. Calculation and PDF values come from the same backend engine used by manual controls.

The context includes the open project and revision, selected region, catalogue, current assignments, estimate, and recent successful edits. A change is acknowledged after the server saves it. Preview and estimate refresh failures are reported separately if the edit already succeeded. The assistant uses the workspace's region selection and saved state. Undo snapshots live in browser memory. Switching projects clears conversation history, selection, and assistant undo. Manual changes or a changed revision invalidate that undo chain. The assistant's tool registry excludes deletion, reset, and overwrite, including in compound commands.

To extend the assistant, add an anchored parser rule and a registered handler, validate and resolve its inputs before dispatch, then reuse the relevant application API. Supply catalogue synonyms with `voice_aliases` on the actual material record and cover the new command in a unit or browser test.

## Speech recognition and privacy

Microphone access is requested when you select **Start listening**. The browser selects its Web Speech recognition provider. On browsers with server-based recognition, microphone audio may go to the browser provider and require internet access. Facade Studio does not collect audio, keep recordings, upload audio to FastAPI, or call an LLM. Typed commands and the transcript history stay in the browser. Project edits go through the existing local API. Optional spoken replies use local English system voices exposed by the browser. [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) · [MDN SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis)

Unsupported browsers, denied permission, silence, and recognition failures fall back to text. Recognition requests English (India). Hindi, Gujarati, and mixed-language commands are outside the tested scope. The browser walkthroughs inject speech events to verify microphone startup, permission denial, network failure, silence, partial transcript review, and final transcript execution. They do not measure live speech-to-text accuracy on a physical microphone.

Faster-Whisper was evaluated as an optional on-device adapter. Its upstream implementation supports CPU INT8 and documents NVIDIA cuBLAS and cuDNN requirements for GPU execution. Adding it would require a separate audio capture and local model pipeline, compatible runtime libraries, and spoken-command latency and accuracy tests. This release uses browser recognition and typed fallback, with no local speech-model installation. [Faster-Whisper upstream](https://github.com/SYSTRAN/faster-whisper)

See the [test report](TEST_REPORT.md) for executed suites and results.
