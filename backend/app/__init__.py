"""
Siri Samruddhi Gold Palace Management Dashboard Backend Application
"""
import os
import sys
from pathlib import Path

if sys.platform == "win32":
    os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

_current_dir = Path(__file__).resolve().parent  
_backend_dir = _current_dir.parent 
_root_dir = _backend_dir.parent 

for _p in [str(_root_dir), str(_backend_dir)]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

__version__ = "1.0.0"
