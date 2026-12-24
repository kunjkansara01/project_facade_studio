"""A pixel has exactly one visible surface owner, or belongs to an opening."""
from collections.abc import Iterator
from math import hypot

import numpy as np

from .schemas import OPENINGS, Point, Reference, Region


def polygon_rows(points: list[Point], size: tuple[int, int]) -> Iterator[tuple[int, int, int]]:
    """Fill at pixel centres with the half-open even/odd scanline rule."""
    width, height = size
    xy = np.asarray(points) * (width, height)
    near = xy
    far = np.roll(xy, -1, axis=0)
    for row in range(max(0, int(xy[:, 1].min())), min(height, int(xy[:, 1].max()) + 1)):
        y = row + 0.5
        crosses = (near[:, 1] > y) != (far[:, 1] > y)
        a, b = near[crosses], far[crosses]
        cuts = np.sort(a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1]))
        for left, right in cuts.reshape(-1, 2):
            x0, x1 = np.ceil([left - 0.5, right - 0.5]).astype(int)
            if x0 < x1:
                yield row, max(0, x0), min(width, x1)


def rasterize(regions: list[Region], size: tuple[int, int]) -> tuple[np.ndarray, set[int]]:
    width, height = size
    owners = np.zeros((height, width), dtype=np.uint8)
    overlaps = set()
    order = sorted(enumerate(regions, 1), key=lambda item: item[1].category in OPENINGS)
    for index, region in order:
        opening = region.category in OPENINGS
        for y, left, right in polygon_rows(region.points, size):
            span = owners[y, left:right]
            if not opening:
                overlaps.update(int(owner) for owner in np.unique(span[span != 0]))
            span[:] = index
    return owners, overlaps


def scale_for(reference: Reference, size: tuple[int, int]) -> float:
    width, height = size
    dx = (reference.end[0] - reference.start[0]) * width
    dy = (reference.end[1] - reference.start[1]) * height
    return reference.feet / hypot(dx, dy)
