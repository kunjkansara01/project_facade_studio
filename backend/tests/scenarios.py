"""Licensed house photographs and hand-traced fixture designs."""
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

ROOT = Path(__file__).resolve().parents[2]


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def region(name, category, points, material=None, override=None):
    return {"id": str(uuid5(NAMESPACE_URL, name)), "name": name, "category": category, "points": points,
            "assignment": {"material_id": material} if material else None, "override": override}


SCENARIOS = [
    {
        "slug": "bungalow", "name": "California bungalow",
        "reference": {"start": [.613, .471], "end": [.676, .471], "feet": 3,
                      "method": "assumed", "label": "Front door width"},
        "regions": [
            region("Front gable wall", "wall", [
                (.275, .409), (.337, .329), (.356, .281), (.45, .229), (.539, .177),
                (.593, .207), (.634, .285), (.672, .448), (.258, .455),
            ], "sage"),
            region("Porch skirt", "wall", [(0.268, .632), (.444, .623), (.422, .681), (.376, .721), (.271, .728)], "stone"),
            region("Gable window", "window", rect(.441, .237, .553, .330)),
        ],
    },
    {
        "slug": "two-storey", "name": "Two-storey residence",
        "reference": {"start": [.467, .634], "end": [.536, .634], "feet": 6,
                      "method": "assumed", "label": "Double door width"},
        "regions": [
            region("Upper wall", "wall", rect(.321, .321, .678, .443), "lime"),
            region("Balcony fascia", "balcony", rect(.321, .518, .676, .540), "tile"),
            region("Balcony railing", "railing", rect(.321, .444, .677, .498), "glass", 28),
            region("Left central pillar", "pillar", rect(.429, .319, .441, .790), "texture"),
            region("Right central pillar", "pillar", rect(.555, .319, .568, .802), "texture"),
            region("Upper left window", "window", rect(.365, .321, .417, .443)),
            region("Upper centre doors", "door", rect(.467, .324, .541, .443)),
            region("Upper right window", "window", rect(.591, .324, .640, .443)),
        ],
    },
]
