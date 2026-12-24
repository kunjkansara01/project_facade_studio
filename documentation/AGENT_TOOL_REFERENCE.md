# Agent tool reference

The versioned planner instructions and schema are in `backend/app/AGENT_INSTRUCTIONS.md` and `agent_planner.py`. A plan contains up to six actions. Each action names an intent and includes only its structured arguments. All proposed numbers must quote the active request. The browser resolves names against real project data and runs the registered tool in `frontend/src/agent.js`. `agentExecution.js` applies revisioned saves and reads actual results.

| Group | Tools and arguments | Output and validation |
|---|---|---|
| Projects | Create, list, open and rename with a project name; save design with optional variant name | Existing project API result. Names limited to 80 characters. Ambiguous opens and duplicate variant names are rejected. |
| Regions | List, select by name, show selection, show summary, navigate via screen | Current labels, selected region or allowlisted screen. Exact matches take precedence. Ambiguity requests a fuller label. |
| Finishes | List by category, apply or recolour by region and material, clear finish, apply named theme | Compatible assignment saved with rate snapshot. Opening exclusions remain protected. Theme changes are reversible. |
| Measurement | Net measurement with region/value/unit; reference distance with existing reference points | Positive values and matching installation basis. Missing points open a guidance path. |
| Rates | Material/labour rate, waste, coverage with region and numeric value | Validated app limits and backend revision. |
| Budget | Estimate, category breakdown, compare budget, request measured alternatives and apply numbered option | Existing estimator produces prices. Missing measurements prevent claiming a budget is met. Numbered options are scoped to a project revision. |
| Output and history | Preview, download report, undo | Existing service response. Failed operations stop or report partial completion. Undo applies to assistant edits. |

For project opening, exact case-insensitive names take precedence, followed by unique phrase matches and conservative one-character typo matching. “Open the second project” uses the numbered order last shown by **List all projects**. Previous project and design commands use workspace history from the current browser session.

The agent exposes no project deletion, design overwrite, automatic polygon creation, arbitrary API dispatch, or code execution.
