# Autonomous agent test report

The executed frontend suite passed 66 tests, including 54 combinations of conversational prefixes and commands, numeric grounding, resolution and assignment, invalid inputs, bounded execution, and undo. The backend suite passed 19 tests. Planner tests inject malformed output, invalid tool names, invented numeric inputs and a provider timeout. All five Chrome walkthroughs passed. The new integration injects a structured model proposal and uses live project, preview, estimation and pricing endpoints.

The local runtime check located three installed Qwen model manifests. Automatic approval review rejected the live model smoke test because the account reached its review usage limit. No local model inference result or latency is claimed. Physical microphone recognition was outside this run. The previous browser speech suite used injected events.
