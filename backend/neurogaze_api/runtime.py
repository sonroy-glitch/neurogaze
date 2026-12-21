import os
from pathlib import Path
from tempfile import gettempdir

ON_VERCEL = os.environ.get("VERCEL") == "1" or "AWS_LAMBDA_FUNCTION_NAME" in os.environ
TEMP_DATA_DIR = Path(gettempdir()) / "neurogaze"
