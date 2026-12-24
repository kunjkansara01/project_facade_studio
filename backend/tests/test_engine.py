import io
import unittest
from decimal import Decimal

import numpy as np
from PIL import Image

from app.catalogue import CATALOGUE
from app.estimate import estimate, quantity
from app.geometry import rasterize, scale_for
from app.images import encode, prepare, render
from app.schemas import MaterialInputs, Reference, Region
from pydantic import ValidationError

from .scenarios import rect, region


class GeometryTests(unittest.TestCase):
    def test_known_wall_minus_window_and_door(self):
        # 20 x 10 ft at 10 px/ft. Openings cover 5 x 4 and 3 x 7 ft.
        regions = [
            Region(**region("Wall", "wall", rect(0, 0, 1, 1), "sage")),
            Region(**region("Window", "window", rect(.1, .1, .35, .5))),
            Region(**region("Door", "door", rect(.65, .3, .8, 1))),
        ]
        owners, conflicts = rasterize(regions, (200, 100))
        self.assertEqual(np.count_nonzero(owners == 1), 15900)
        reference = Reference(start=(0, 0), end=(1, 0), feet=20)
        self.assertEqual(scale_for(reference, (200, 100)), 0.1)
        result = estimate(regions, {str(regions[0].id): CATALOGUE["sage"]}, reference, owners, conflicts)
        self.assertAlmostEqual(result["rows"][0]["measurement"], 159)

    def test_later_region_and_openings_are_exclusive(self):
        regions = [
            Region(**region("Left", "wall", rect(.1, .1, .6, .8))),
            Region(**region("Right", "pillar", rect(.4, .2, .9, .7))),
            Region(**region("Window", "window", rect(.5, .3, .7, .5))),
        ]
        owners, conflicts = rasterize(regions, (100, 100))
        self.assertEqual(np.count_nonzero(owners == 1), 2500)
        self.assertEqual(np.count_nonzero(owners == 2), 2100)
        self.assertEqual(np.count_nonzero(owners == 3), 400)
        self.assertEqual(conflicts, {1})
        self.assertEqual(int(owners[35, 55]), 3)

    def test_invalid_vertices_and_reference(self):
        for points in (
            [(0, 0), (1, 1), (0, 1), (.9, 0)],
            [(-.1, 0), (1, 0), (.5, 1)],
            [(0, 0), (0, 0), (.5, 1)],
        ):
            with self.subTest(points=points), self.assertRaises(ValidationError):
                Region(**region("Invalid", "wall", points))
        with self.assertRaises(ValidationError):
            Reference(start=(0, 0), end=(0, 0), feet=10)


class EstimateTests(unittest.TestCase):
    def test_quantity_formulas(self):
        cases = [("sage", 500, "10", "11"), ("sage", 200, "4", "4.4"),
                 ("tile", 100, "25", "28"), ("stone", 150, "150", "165"), ("glass", 25, "25", "25"),
                 ("texture", 100, "100", "108"), ("metal", 20, "20", "20.6"), ("panel", 60, "10", "11")]
        for key, measure, base, required in cases:
            with self.subTest(material=key, measure=measure):
                self.assertEqual(quantity(measure, CATALOGUE[key]), (Decimal(base), Decimal(required)))
        tile = CATALOGUE["tile"].model_copy(update={"waste": 0})
        self.assertEqual(quantity(100.00000000000001, tile)[1], 25)
        self.assertEqual(quantity(100.001, tile)[1], 26)

    def test_net_override_and_cost_totals(self):
        wall = Region(**region("Main", "wall", rect(0, 0, 1, 1), "sage", 100))
        railing = Region(**region("Rail", "railing", rect(0, 0, .5, .2), "glass", 10))
        material = CATALOGUE["sage"].model_copy(update={"coverage": 10, "coats": 1, "waste": 0,
                                                        "material_rate": 200, "labour_rate": 30})
        regions = [wall, railing]
        owners, conflicts = rasterize(regions, (200, 100))
        result = estimate(regions, {str(wall.id): material, str(railing.id): CATALOGUE["glass"]},
                          None, owners, conflicts)
        row = result["rows"][0]
        self.assertEqual((row["measurement"], row["material_cost"], row["labour_cost"], row["total"]),
                         (100, 2000, 3000, 5000))
        self.assertEqual(row["method"], "Manual net measurement")
        self.assertEqual(result["grand_total"], 19000)
        self.assertEqual(sum(group["total"] for group in result["categories"]), 19000)

    def test_rail_projection_and_missing_measurement(self):
        rail = Region(**region("Rail", "railing", rect(.2, .2, .7, .4), "glass"))
        materials = {str(rail.id): CATALOGUE["glass"]}
        owners, conflicts = rasterize([rail], (200, 100))
        pending = estimate([rail], materials, None, owners, conflicts)
        self.assertIsNone(pending["rows"][0]["measurement"])
        self.assertTrue(pending["warnings"])
        scaled = estimate([rail], materials, Reference(start=(0, 0), end=(1, 0), feet=20, method="assumed"),
                          owners, conflicts)
        self.assertEqual(scaled["rows"][0]["measurement"], 10)
        self.assertEqual(scaled["rows"][0]["method"], "Assumption-based estimate")

    def test_invalid_rate_inputs(self):
        for field, value in (("material_rate", -1), ("coverage", 0), ("waste", 101), ("labour_rate", float("inf"))):
            defaults = CATALOGUE["sage"].model_dump(include=set(MaterialInputs.model_fields))
            defaults[field] = value
            with self.subTest(field=field), self.assertRaises(ValidationError):
                MaterialInputs(**defaults)


class ImageTests(unittest.TestCase):
    def test_exif_orientation_and_resize(self):
        source = Image.effect_noise((2100, 1000), 20).convert("RGB")
        exif = source.getexif()
        exif[274] = 6
        raw = io.BytesIO()
        source.save(raw, format="JPEG", exif=exif)
        processed, metadata = prepare(raw.getvalue())
        self.assertEqual((metadata["width"], metadata["height"]), (686, 1440))
        self.assertEqual(Image.open(io.BytesIO(processed)).size, (686, 1440))

    def test_blending_changes_only_owned_pixels(self):
        base = Image.new("RGB", (40, 40), (160, 160, 160))
        owners = np.zeros((40, 40), dtype=np.uint8)
        owners[5:20, 5:20] = 1
        owners[20:35, 20:35] = 2
        owners[11:13, 10:12] = 3
        preview = render(encode(base), owners, {1: CATALOGUE["stone"], 2: CATALOGUE["sage"]})
        pixels = np.array(Image.open(io.BytesIO(preview)))
        unassigned = ~np.isin(owners, (1, 2))
        self.assertTrue(np.array_equal(pixels[unassigned], np.asarray(base)[unassigned]))
        self.assertTrue(np.any(pixels[owners == 1] != 160))
        self.assertTrue(np.any(pixels[owners == 2] != 160))
        self.assertFalse(np.array_equal(pixels[10, 10], pixels[25, 25]))
        for key in ("panel", "metal"):
            with self.subTest(finish=key):
                finish = render(encode(base), owners, {1: CATALOGUE[key]})
                sample = np.array(Image.open(io.BytesIO(finish)))
                self.assertTrue(np.array_equal(sample[owners != 1], np.asarray(base)[owners != 1]))
                self.assertGreater(len(np.unique(sample[owners == 1], axis=0)), 2)
