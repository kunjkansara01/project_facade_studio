"""Authoritative measurement, quantity and money calculations."""
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal

import numpy as np

from .geometry import scale_for
from .schemas import OPENINGS, Material, Reference, Region

ASSUMPTIONS = (
    "A single photo estimates visible surfaces on the reference plane. Perspective, depth and hidden faces can change true measurements.",
    "Manual overrides are final net installation measurements. Subtract openings and overlaps before entering a manual measurement.",
    "Illustrative INR rates. Tax, scaffolding, transport, contingency and site-specific costs are excluded.",
    "Conceptual preview and advisory estimate. Verify dimensions and rates on site before procurement.",
)


def dec(value: float) -> Decimal:
    return Decimal(str(value))


def money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def quantity(measure: float, material: Material) -> tuple[Decimal, Decimal]:
    base = dec(measure) * material.coats / dec(material.coverage)
    required = base * (1 + dec(material.waste) / 100)
    if material.whole:
        # A float-derived area can land a few machine digits above an integer.
        nearest = required.to_integral_value(rounding=ROUND_HALF_UP)
        if nearest > 0 and abs(required - nearest) < Decimal("0.0000000001"):
            required = nearest
        required = required.to_integral_value(rounding=ROUND_CEILING)
    return base, required


def estimate(regions: list[Region], materials: dict[str, Material], reference: Reference | None,
             owners: np.ndarray, overlaps: set[int]) -> dict:
    height, width = owners.shape
    scale = scale_for(reference, (width, height)) if reference else None
    rows, warnings, categories = [], [], {}
    counts = np.bincount(owners.ravel(), minlength=len(regions) + 1)
    for index, region in enumerate(regions, 1):
        if region.category in OPENINGS:
            continue
        material = materials.get(str(region.id))
        basis = "running ft" if region.category == "railing" else "sq ft"
        method = "Measurement needed"
        measure = None
        if region.override is not None:
            measure, method = region.override, "Manual net measurement"
        elif scale is not None:
            if basis == "running ft":
                measure = int(np.count_nonzero(np.any(owners == index, axis=0))) * scale
            else:
                measure = int(counts[index]) * scale ** 2
            method = "Assumption-based estimate" if reference.method == "assumed" else "Reference-based estimate"
        row = {"region_id": str(region.id), "region": region.name, "category": region.category,
               "measurement": measure, "basis": basis, "method": method, "material": None}
        if index in overlaps:
            warnings.append(f"{region.name}: later regions take precedence at overlaps.")
        if counts[index] == 0:
            warnings.append(f"{region.name}: no visible pixels remain after masks are applied.")
        if material and measure is None:
            warnings.append(f"{region.name}: add a reference or net measurement to price this material.")
        if material:
            row.update(material=material.name, material_id=material.id, material_category=material.category,
                       unit=material.unit, coverage=material.coverage, coats=material.coats, waste=material.waste,
                       material_rate=material.material_rate, labour_rate=material.labour_rate)
        if material and measure is not None:
            base, required = quantity(measure, material)
            supplies = money(required * dec(material.material_rate))
            labour = money(dec(measure) * dec(material.labour_rate))
            row.update(base_quantity=float(base), quantity=float(required), allowance=float(required - base),
                       material_cost=float(supplies), labour_cost=float(labour), total=float(supplies + labour))
            group = categories.setdefault(material.category, {"material_cost": Decimal(0), "labour_cost": Decimal(0)})
            group["material_cost"] += supplies
            group["labour_cost"] += labour
        rows.append(row)
    groups = [{"category": label, **{key: float(value) for key, value in group.items()},
               "total": float(sum(group.values()))} for label, group in sorted(categories.items())]
    grand_total = sum(sum(group.values()) for group in categories.values())
    return {"rows": rows, "categories": groups, "grand_total": float(grand_total),
            "currency": "INR", "scale": scale, "warnings": warnings, "assumptions": ASSUMPTIONS}
