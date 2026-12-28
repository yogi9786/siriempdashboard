"""Shared sorting helpers for Employee directories."""
import re
from typing import Any, Tuple


def employee_code_sort_key(emp: Any) -> Tuple[int, str, int, str]:
    """Sort employees in ascending numeric order by employee_code (e.g. EMP-YEL-001, EMP-YEL-002, ...)."""
    code = str(getattr(emp, "employee_code", "") or "").strip().upper()
    m = re.search(r"^(.*?)(\d+)$", code)
    if m:
        prefix = m.group(1).rstrip("-")
        num = int(m.group(2))
        return (0, prefix, num, code)
    return (1, code, 0, str(getattr(emp, "full_name", "") or ""))
