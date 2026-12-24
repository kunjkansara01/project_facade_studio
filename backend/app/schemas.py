"""Validation for project state and material parameters."""
from math import hypot
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Coordinate = Annotated[float, Field(ge=0, le=1)]
Point = tuple[Coordinate, Coordinate]
Distance = Annotated[float, Field(gt=0, le=100_000)]
Rate = Annotated[float, Field(ge=0, le=10_000_000)]
Category = Literal["wall", "window", "door", "balcony", "pillar", "parapet", "gate", "roof", "railing", "other"]
OPENINGS = {"window", "door"}
Name = Annotated[str, Field(min_length=1, max_length=80)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class MaterialInputs(Input):
    coverage: float = Field(ge=0.001, le=100_000)
    material_rate: Rate
    labour_rate: Rate
    waste: float = Field(ge=0, le=100)
    coats: int = Field(ge=1, le=12)


class Material(MaterialInputs):
    id: str
    name: str
    category: str
    description: str
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    texture: Literal["paint", "stone", "tile", "texture", "glass", "metal", "panel"]
    unit: str
    basis: Literal["sq ft", "running ft"]
    whole: bool
    compatible: list[Category]
    voice_aliases: list[str] = Field(default_factory=list)


class Assignment(Input):
    material_id: str = Field(min_length=1, max_length=40)
    inputs: MaterialInputs | None = None


def cross(a: Point, b: Point, c: Point) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def intersects(a: Point, b: Point, c: Point, d: Point) -> bool:
    def orientation(p: Point, q: Point, r: Point) -> int:
        turn = cross(p, q, r)
        if abs(turn) < 1e-12:
            return 0
        return 1 if turn > 0 else -1

    if any(max(min(a[i], b[i]), min(c[i], d[i])) > min(max(a[i], b[i]), max(c[i], d[i])) for i in range(2)):
        return False
    return orientation(a, b, c) * orientation(a, b, d) <= 0 and orientation(c, d, a) * orientation(c, d, b) <= 0


class Region(Input):
    id: UUID
    name: Name
    category: Category
    points: list[Point] = Field(min_length=3, max_length=64)
    assignment: Assignment | None = None
    override: Distance | None = None

    @field_validator("points")
    @classmethod
    def simple_polygon(cls, points: list[Point]) -> list[Point]:
        edges = list(zip(points, points[1:] + points[:1]))
        area_twice = abs(sum(a[0] * b[1] - a[1] * b[0] for a, b in edges))
        if len(set(points)) != len(points) or area_twice < 0.000002:
            raise ValueError("Draw a larger polygon using distinct points.")
        for index, (a, b) in enumerate(edges):
            for other in range(index + 2, len(edges)):
                if index == 0 and other == len(edges) - 1:
                    continue
                if intersects(a, b, *edges[other]):
                    raise ValueError("Polygon edges cannot cross. Check the vertex order.")
        return points

    @model_validator(mode="after")
    def opening_is_excluded(self):
        if self.category in OPENINGS and (self.assignment or self.override):
            raise ValueError("Windows and doors are opening exclusions.")
        return self


class Reference(Input):
    start: Point
    end: Point
    feet: Distance
    method: Literal["actual", "assumed"] = "actual"
    label: Name = "Reference distance"

    @model_validator(mode="after")
    def distinct_points(self):
        if hypot(self.end[0] - self.start[0], self.end[1] - self.start[1]) < 0.002:
            raise ValueError("Select two distinct reference points.")
        return self


class ProjectName(Input):
    name: Name


class ProjectUpdate(ProjectName):
    revision: int = Field(ge=0)
    regions: list[Region] = Field(max_length=48)
    reference: Reference | None = None

    @field_validator("regions")
    @classmethod
    def unique_regions(cls, regions: list[Region]) -> list[Region]:
        if len({region.id for region in regions}) != len(regions):
            raise ValueError("Region IDs must be unique.")
        return regions
