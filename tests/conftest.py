"""Give database-backed tests an isolated SQLite database before app imports."""

import os
import tempfile
from pathlib import Path


os.environ.setdefault(
    "CIP_DATABASE_URL",
    f"sqlite:///{Path(tempfile.gettempdir()) / f'schemelens_tests_{os.getpid()}.sqlite'}",
)
