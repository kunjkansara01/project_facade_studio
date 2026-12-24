"""Local language planning. Proposals carry no execution privileges."""
import json
import os
from pathlib import Path
from threading import BoundedSemaphore
from typing import Literal
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

from pydantic import Field, ValidationError, model_validator

from .catalogue import CATALOGUE
from .schemas import Input

Intent = Literal["list_regions", "select_region", "list_materials", "apply_material", "change_color",
                 "set_measurement", "set_reference_measurement", "update_material_rate", "update_labour_rate",
                 "update_wastage", "generate_preview", "calculate_estimate", "get_cost_breakdown", "save_design",
                 "undo_last_action", "download_report", "navigate", "selected_region", "project_summary",
                 "remove_material", "update_coverage", "compare_budget", "recommend_materials"]
NUMERIC = {"set_measurement", "set_reference_measurement", "update_material_rate", "update_labour_rate",
           "update_wastage", "update_coverage", "compare_budget"}


class Action(Input):
    intent: Intent
    region: str | None = Field(None, max_length=80)
    material: str | None = Field(None, max_length=80)
    finish: str | None = Field(None, max_length=80)
    category: str | None = Field(None, max_length=80)
    name: str | None = Field(None, max_length=80)
    value_text: str | None = Field(None, max_length=80)
    unit: Literal["sq ft", "running ft", "ft"] | None = None
    measure: Literal["area", "length", "measurement"] | None = None
    screen: Literal["photo", "regions", "materials", "preview", "estimate", "report"] | None = None
    paint: bool = False

    @model_validator(mode="after")
    def required_fields(self):
        for field, intents in (
            ("value_text", NUMERIC), ("screen", {"navigate"}), ("region", {"select_region"}),
            ("material", {"apply_material", "change_color"}),
        ):
            if self.intent in intents and not getattr(self, field):
                raise ValueError(f"{field} is required for {self.intent}")
        return self


class Proposal(Input):
    actions: list[Action] = Field(default_factory=list, max_length=6)
    clarification: str = Field("", max_length=300)


class PlanningRequest(Input):
    transcript: str = Field(min_length=1, max_length=500)
    selected: str | None = Field(None, max_length=80)
    recent: list[str] = Field(default_factory=list, max_length=3)

    @model_validator(mode="after")
    def bound_context(self):
        if any(len(item) > 300 for item in self.recent):
            raise ValueError("Conversation context is too large")
        return self


INSTRUCTIONS = Path(__file__).with_name("AGENT_INSTRUCTIONS.md").read_text(encoding="utf-8")
LOCAL = build_opener(ProxyHandler({}))
CAPACITY = BoundedSemaphore(1)


def plan(request: PlanningRequest, project: dict | None) -> dict:
    model = os.getenv("FACADE_AGENT_MODEL", "qwen3:4b-instruct").strip()
    if not model or not CAPACITY.acquire(blocking=False):
        return {"source": "fallback"}
    try:
        project = project or {}
        regions = [{"name": region["name"], "category": region["category"],
                    "material": (region.get("assignment") or {}).get("material_id")}
                   for region in project.get("regions", [])[:48]]
        payload = {"model": model, "stream": False, "think": False, "format": Proposal.model_json_schema(),
                   "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 550},
                   "messages": [{"role": "system", "content": INSTRUCTIONS},
                                {"role": "user", "content": json.dumps({
                                    "request": request.transcript, "recent_user_requests": request.recent,
                                    "selected": request.selected, "regions": regions,
                                    "catalogue": [{"name": item.name, "category": item.category,
                                                   "aliases": item.voice_aliases, "compatible": item.compatible}
                                                  for item in CATALOGUE.values()],
                                })}]}
        call = Request("http://127.0.0.1:11434/api/chat", data=json.dumps(payload).encode(),
                       headers={"Content-Type": "application/json"})
        for attempt in range(2):
            try:
                with LOCAL.open(call, timeout=18 if attempt == 0 else 8) as response:
                    raw = json.loads(response.read(65536))
                proposal = Proposal.model_validate_json(raw["message"]["content"])
                for action in proposal.actions:
                    if action.intent in NUMERIC and action.value_text.casefold() not in request.transcript.casefold():
                        raise ValueError("Numeric input must be quoted from the current request")
                return {"source": "ollama", **proposal.model_dump(exclude_none=True)}
            except (ValidationError, ValueError, KeyError, TypeError):
                continue
            except (URLError, OSError):
                break
    finally:
        CAPACITY.release()
    return {"source": "fallback"}
