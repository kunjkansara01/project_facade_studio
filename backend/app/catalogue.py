import json
from pathlib import Path

from .schemas import Material, MaterialInputs, Region

CATALOGUE = {
    entry.id: entry
    for raw in json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
    for entry in [Material.model_validate(raw)]
}


def resolve_materials(regions: list[Region], previous: dict) -> dict[str, Material]:
    """Use saved material metadata for an unchanged region/material pair."""
    resolved = {}
    for region in regions:
        if region.assignment is None:
            continue
        key = str(region.id)
        saved = previous.get(key)
        material = CATALOGUE.get(region.assignment.material_id)
        if saved and saved["id"] == region.assignment.material_id:
            material = Material.model_validate(saved)
        if material is None or region.category not in material.compatible:
            raise ValueError(f"{region.name}: choose a compatible material.")
        if region.assignment.inputs:
            inputs = region.assignment.inputs.model_dump()
            if material.texture != "paint" and inputs["coats"] != 1:
                raise ValueError(f"{region.name}: coats are configurable for paint only.")
            material = material.model_copy(update=inputs)
        region.assignment.inputs = MaterialInputs.model_validate(material.model_dump(include=set(MaterialInputs.model_fields)))
        resolved[key] = material
    return resolved
