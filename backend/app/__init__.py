"""
Siri Samruddhi Gold Palace Management Dashboard Backend Application
"""
import os
import sys
from pathlib import Path

# On Windows, Smart App Control can block SQLAlchemy Cython .pyd extensions (_row_cy, _processors_cy)
if sys.platform == "win32":
    os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

# Automatically ensure workspace root and backend folder are in sys.path
_current_dir = Path(__file__).resolve().parent  # app
_backend_dir = _current_dir.parent  # backend
_root_dir = _backend_dir.parent  # workspace root

for _p in [str(_root_dir), str(_backend_dir)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

__version__ = "1.0.0"
