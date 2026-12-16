import json
import logging
import threading
import time
from typing import Any, Dict, Optional, Tuple

from backend.app.core.config import settings

logger = logging.getLogger("cache")

_redis_client = None
_redis_init_attempted = False
_redis_init_lock = threading.Lock()


def get_redis_client():
    """Return a shared Redis client if REDIS_URL is configured and reachable, else None."""
    global _redis_client, _redis_init_attempted
    redis_url = (getattr(settings, "REDIS_URL", None) or "").strip()
    if not redis_url:
        return None
    if _redis_client is not None:
        return _redis_client
    with _redis_init_lock:
        if _redis_client is not None:
            return _redis_client
        if _redis_init_attempted:
            return None
        _redis_init_attempted = True
        try:
            import redis  # type: ignore

            client = redis.Redis.from_url(
                redis_url,
                decode_responses=True,
                socket_connect_timeout=1.5,
                socket_timeout=1.5,
                health_check_interval=30,
            )
            client.ping()
            _redis_client = client
            logger.info("Connected to Redis cache/lock backend.")
            return _redis_client
        except Exception as exc:
            logger.warning(f"Redis unavailable ({exc}); using thread-safe in-memory cache fallback.")
            return None


class CacheManager:
    """
    Unified Redis + thread-safe in-memory TTL cache manager.
    All keys are namespaced by scope (branch:{id}, emp:{id}, admin) so concurrent
    users never share or leak each other's cached responses.
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._store: Dict[str, Tuple[float, str]] = {}  # key -> (expires_at, json_str)
        self._prefix = getattr(settings, "CACHE_KEY_PREFIX", "siridash:")

    def _full_key(self, key: str) -> str:
        return f"{self._prefix}{key}"

    def get(self, key: str) -> Optional[Any]:
        fk = self._full_key(key)
        client = get_redis_client()
        if client is not None:
            try:
                raw = client.get(fk)
                if raw is not None:
                    return json.loads(raw)
                return None
            except Exception as exc:
                logger.debug(f"Redis get error for {fk}: {exc}")

        now = time.monotonic()
        with self._lock:
            entry = self._store.get(fk)
            if not entry:
                return None
            exp, raw = entry
            if now >= exp:
                self._store.pop(fk, None)
                return None
            return json.loads(raw)

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        ttl = int(ttl_seconds or getattr(settings, "CACHE_TTL_SECONDS", 25) or 25)
        if ttl <= 0:
            return
        fk = self._full_key(key)
        payload = json.dumps(value, default=str)

        client = get_redis_client()
        if client is not None:
            try:
                client.setex(fk, ttl, payload)
                return
            except Exception as exc:
                logger.debug(f"Redis setex error for {fk}: {exc}")

        exp = time.monotonic() + ttl
        with self._lock:
            self._store[fk] = (exp, payload)

    def delete(self, key: str) -> None:
        fk = self._full_key(key)
        client = get_redis_client()
        if client is not None:
            try:
                client.delete(fk)
            except Exception as exc:
                logger.debug(f"Redis delete error for {fk}: {exc}")
        with self._lock:
            self._store.pop(fk, None)

    def invalidate_prefix(self, prefix: str) -> int:
        full_prefix = self._full_key(prefix)
        removed = 0

        client = get_redis_client()
        if client is not None:
            try:
                cursor = 0
                pattern = f"{full_prefix}*"
                while True:
                    cursor, keys = client.scan(cursor=cursor, match=pattern, count=200)
                    if keys:
                        removed += client.delete(*keys)
                    if cursor == 0:
                        break
            except Exception as exc:
                logger.debug(f"Redis invalidate_prefix error for {full_prefix}: {exc}")

        with self._lock:
            to_del = [k for k in self._store if k.startswith(full_prefix)]
            for k in to_del:
                self._store.pop(k, None)
                removed += 1
        return removed

    def invalidate_branch(self, branch_id: Optional[int]) -> None:
        if branch_id is not None:
            self.invalidate_prefix(f"branch:{branch_id}:")

    def invalidate_employee(self, employee_id: Optional[int]) -> None:
        if employee_id is not None:
            self.invalidate_prefix(f"emp:{employee_id}:")

    def invalidate_admin(self) -> None:
        self.invalidate_prefix("admin:")

    def invalidate_activity_scopes(
        self,
        branch_id: Optional[int] = None,
        employee_id: Optional[int] = None,
    ) -> None:
        """Clear all relevant caches whenever customer/report/approval data changes."""
        self.invalidate_branch(branch_id)
        self.invalidate_employee(employee_id)
        self.invalidate_admin()

    def clear_all(self) -> int:
        return self.invalidate_prefix("")

    def status(self) -> Dict[str, Any]:
        client = get_redis_client()
        with self._lock:
            mem_keys = len(self._store)
        return {
            "backend": "redis" if client is not None else "in_memory",
            "redis_configured": bool((getattr(settings, "REDIS_URL", None) or "").strip()),
            "redis_connected": client is not None,
            "in_memory_keys": mem_keys,
            "default_ttl_seconds": int(getattr(settings, "CACHE_TTL_SECONDS", 25) or 25),
        }


cache = CacheManager()
