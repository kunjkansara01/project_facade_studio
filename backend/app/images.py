"""Validate originals and render deterministic, shading-preserving materials."""
import io

import numpy as np
from PIL import Image, ImageColor, ImageFilter, ImageOps, UnidentifiedImageError

from .config import PROCESSING_EDGE
from .schemas import Material

Image.MAX_IMAGE_PIXELS = 36_000_000


def encode(image: Image.Image, file_format: str = "PNG") -> bytes:
    output = io.BytesIO()
    image.save(output, format=file_format, **({"quality": 90} if file_format == "JPEG" else {}))
    return output.getvalue()


def prepare(raw: bytes) -> tuple[bytes, dict]:
    if not raw:
        raise ValueError("Choose a non-empty JPG or PNG photograph.")
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as check:
            kind = check.format
            if check.width * check.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("The image exceeds 36 megapixels. Resize it and try again.")
            check.verify()
        with Image.open(io.BytesIO(raw)) as source:
            oriented = ImageOps.exif_transpose(source)
            if min(oriented.size) < 240 or max(oriented.size) < 480:
                raise ValueError("Use an image at least 480 px on its long side and 240 px on its short side.")
            oriented.thumbnail((PROCESSING_EDGE, PROCESSING_EDGE))
            if "A" in oriented.getbands() or "transparency" in oriented.info:
                rgba = oriented.convert("RGBA")
                background = Image.new("RGBA", rgba.size, "white")
                oriented = Image.alpha_composite(background, rgba)
            image = oriented.convert("RGB")
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError("The image exceeds 36 megapixels. Resize it and try again.") from exc
    except (UnidentifiedImageError, OSError, SyntaxError, EOFError) as exc:
        raise ValueError("This file could not be read as a valid JPG or PNG photograph.") from exc
    sample = image.convert("L")
    sample.thumbnail((640, 640))
    gray = np.array(sample)
    if np.mean(gray < 25) > 0.93:
        raise ValueError("The photo is too dark. Try a clear daylight exterior photo.")
    if np.mean(gray > 240) > 0.93:
        raise ValueError("The photo is overexposed. Try an evenly lit exterior photo.")
    warnings = []
    values = gray.astype(np.int16)
    laplacian = values[1:-1, :-2] + values[1:-1, 2:] + values[:-2, 1:-1] + values[2:, 1:-1] - 4 * values[1:-1, 1:-1]
    if laplacian.var() < 16:
        warnings.append("This image may be blurred. A sharper photo will make edges easier to trace.")
    return encode(image), {"width": image.width, "height": image.height, "format": kind, "warnings": warnings}


def material_pattern(kind: str, x: np.ndarray, y: np.ndarray, step: float) -> np.ndarray:
    grain = (np.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 * 2 - 1
    if kind == "stone":
        row = np.floor(y / (step * 0.62))
        offset = x + (row % 2) * step / 2
        joint = (offset % step < 1.5) | (y % (step * 0.62) < 1.3)
        return 0.99 + 0.10 * np.sin(np.floor(offset / step) * 3.8 + row * 1.7) + grain * 0.09 - joint * 0.24
    if kind == "tile":
        return 1.02 + grain * 0.02 - ((x % step < 1.2) | (y % step < 1.2)) * 0.21
    if kind == "panel":
        return 1.04 + np.sin(x / 2.5) * 0.07 + grain * 0.02 - (x % (step / 3) < 1.4) * 0.27
    if kind == "glass":
        return 1 + np.sin((x + y * 2) / step) * 0.11 - (x % (step * 2) < 2.2) * 0.35
    if kind == "metal":
        return 1.22 - (x % (step / 3) < 2.4) * 0.41
    if kind == "texture":
        return 1 + grain * 0.12
    return np.ones_like(x)


def render(processed: bytes, owners: np.ndarray, assignments: dict[int, Material]) -> bytes:
    source = Image.open(io.BytesIO(processed)).convert("RGB")
    original = np.asarray(source)
    output = original.copy()
    gray = np.asarray(source.convert("L"), dtype=np.float32)
    for index, material in assignments.items():
        mask = owners == index
        ys, xs = np.nonzero(mask)
        if not len(xs):
            continue
        box = np.s_[ys.min():ys.max()+1, xs.min():xs.max()+1]
        local = mask[box]
        neutral = max(float(np.percentile(gray[box][local], 72)), 58)
        shading = np.clip((gray[box][local] + 35) / (neutral + 35), 0.36, 1.35)
        step = max(16, source.width / 29)
        pattern = material_pattern(material.texture, xs, ys, step)
        color = np.array(ImageColor.getrgb(material.color))
        target = shading[:, None] * pattern[:, None] * color
        soft = Image.fromarray(local.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(0.9))
        opacity = 0.53 if material.texture == "glass" else 0.78
        mix = np.asarray(soft)[local, None] * (opacity / 255.0)
        mixed = original[box][local] * (1 - mix) + target * mix
        output[box][local] = np.clip(np.rint(mixed), 0, 255).astype(np.uint8)
    return encode(Image.fromarray(output))
