import os
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
setting = Path(os.getenv("FACADE_DATA_DIR", "data"))
DATA = setting if setting.is_absolute() else ROOT / setting
MAX_UPLOAD = int(os.getenv("FACADE_MAX_UPLOAD_MB", "15")) * 1024 * 1024
MAX_STATE = 384 * 1024
PROCESSING_EDGE = 1440

PUBLIC_ORIGIN = (os.getenv("FACADE_PUBLIC_ORIGIN") or os.getenv("RENDER_EXTERNAL_URL", "")).rstrip("/")
if PUBLIC_ORIGIN:
    public_url = urlsplit(PUBLIC_ORIGIN)
    if public_url.scheme != "https" or not public_url.hostname or public_url.netloc != public_url.hostname or public_url.path or public_url.query or public_url.fragment:
        raise ValueError("FACADE_PUBLIC_ORIGIN must be the canonical HTTPS origin without a path.")
    if len(os.getenv("FACADE_SESSION_SECRET", "")) < 32:
        raise ValueError("Hosted mode requires a persistent FACADE_SESSION_SECRET of at least 32 characters.")
