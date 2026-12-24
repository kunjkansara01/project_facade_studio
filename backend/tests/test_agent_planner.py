import json
import unittest
from io import BytesIO
from unittest.mock import patch

from app.agent_planner import PlanningRequest, Proposal, complete_outputs, plan
from pydantic import ValidationError


class PlannerTests(unittest.TestCase):
    def test_explicit_preview_is_restored_before_estimate(self):
        proposal = Proposal.model_validate({"actions": [{"intent": "apply_material", "material": "Stone"},
                                                        {"intent": "calculate_estimate"}]})
        complete_outputs(proposal, "Apply stone, show a preview and give me the total cost")
        self.assertEqual([item.intent for item in proposal.actions], ["apply_material", "generate_preview", "calculate_estimate"])

    def test_structured_actions_and_bounded_retry(self):
        answer = json.dumps({"actions": [{"intent": "select_region", "region": "Balcony"}]})
        with patch("app.agent_planner.LOCAL.open", side_effect=[
            BytesIO(b"broken"), BytesIO(json.dumps({"message": {"content": answer}}).encode())
        ]) as call:
            result = plan(PlanningRequest(transcript="Work on the balcony"), {})
        self.assertEqual(result["source"], "ollama")
        self.assertEqual(result["actions"][0]["region"], "Balcony")
        self.assertEqual(call.call_count, 2)

    def test_unregistered_actions_and_missing_fields(self):
        for action in ({"intent": "shell"}, {"intent": "apply_material"}, {"intent": "navigate", "screen": "external"}):
            with self.assertRaises(ValidationError):
                Proposal.model_validate({"actions": [action]})

    def test_grounding_and_provider_failure(self):
        answer = json.dumps({"actions": [{"intent": "set_measurement", "value_text": "999"}]})
        envelopes = [BytesIO(json.dumps({"message": {"content": answer}}).encode()) for _ in range(2)]
        with patch("app.agent_planner.LOCAL.open", side_effect=envelopes):
            self.assertEqual(plan(PlanningRequest(transcript="Set the area to 50"), {}), {"source": "fallback"})
        with patch("app.agent_planner.LOCAL.open", side_effect=TimeoutError):
            self.assertEqual(plan(PlanningRequest(transcript="Can you help?"), {}), {"source": "fallback"})
