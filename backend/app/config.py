import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
setting = Path(os.getenv("FACADE_DATA_DIR", "data"))
DATA = setting if setting.is_absolute() else ROOT / setting
MAX_UPLOAD = int(os.getenv("FACADE_MAX_UPLOAD_MB", "15")) * 1024 * 1024
MAX_STATE = 384 * 1024
PROCESSING_EDGE = 1440
