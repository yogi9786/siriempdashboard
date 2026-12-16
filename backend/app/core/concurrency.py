import logging
import threading
import time
import uuid
from contextlib import contextmanager
from typing import Dict, Iterator

from backend.app.core.cache import get_redis_client
from backend.app.core.config import settings

logger = logging.getLogger("concurrency")

_local_locks_guard = threading.Lock()
_local_locks: Dict[str, threading.Lock] = {}

_dedup_guard = threading.Lock()
_local_dedup: Dict[str, float] = {}


def _get_local_lock(key: str) -> threading.Lock:
    with _local_locks_guard:
        lock = _local_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _local_locks[key] = lock
        return lock


@contextmanager
def acquire_key_lock(key: str, ttl_seconds: int = 15, wait_timeout: float = 5.0) -> Iterator[bool]:
    """
    Acquire a per-key lock (Redis SET NX EX across workers, or threading.Lock locally).
    Different keys run fully concurrently; identical keys serialize safely.
    """
    prefix = getattr(settings, "CACHE_KEY_PREFIX", "siridash:")
    lock_key = f"{prefix}lock:{key}"
    client = get_redis_client()

    if client is not None:
        token = uuid.uuid4().hex
        deadline = time.monotonic() + wait_timeout
        acquired = False
        try:
            while time.monotonic() < deadline:
                try:
                    if client.set(lock_key, token, nx=True, ex=ttl_seconds):
                        acquired = True
                        break
                except Exception as exc:
                    logger.debug(f"Redis lock error for {lock_key}: {exc}")
                    break
                time.sleep(0.05)

            if acquired:
                yield True
                return
        finally:
            if acquired:
                try:
                    # Release only if we still hold the token
                    script = (
                        "if redis.call('get', KEYS[1]) == ARGV[1] "
                        "then return redis.call('del', KEYS[1]) else return 0 end"
                    )
                    client.eval(script, 1, lock_key, token)
                except Exception:
                    pass

    # Fallback / local worker lock
    local_lock = _get_local_lock(lock_key)
    acquired_local = local_lock.acquire(timeout=wait_timeout)
    try:
        yield acquired_local
    finally:
        if acquired_local:
            local_lock.release()


def shared_dedup_check_and_mark(key: str, ttl_seconds: int = 60) -> bool:
    """
    Atomically check if `key` was already processed within `ttl_seconds`.
    Returns True if it IS a duplicate (already marked), False if newly marked.
    Works across Gunicorn/Nginx workers when Redis is configured.
    """
    prefix = getattr(settings, "CACHE_KEY_PREFIX", "siridash:")
    dedup_key = f"{prefix}dedup:{key}"
    client = get_redis_client()

    if client is not None:
        try:
            # SET NX EX returns True only if key did not exist
            was_set = client.set(dedup_key, "1", nx=True, ex=ttl_seconds)
            return not bool(was_set)
        except Exception as exc:
            logger.debug(f"Redis dedup error for {dedup_key}: {exc}")

    now = time.monotonic()
    with _dedup_guard:
        # Prune expired entries occasionally
        if len(_local_dedup) > 1000:
            expired = [k for k, exp in _local_dedup.items() if now >= exp]
            for k in expired:
                _local_dedup.pop(k, None)

        exp = _local_dedup.get(dedup_key)
        if exp is not None and now < exp:
            return True
        _local_dedup[dedup_key] = now + ttl_seconds
        return False


def clear_dedup_key(key: str) -> None:
    prefix = getattr(settings, "CACHE_KEY_PREFIX", "siridash:")
    dedup_key = f"{prefix}dedup:{key}"
    client = get_redis_client()
    if client is not None:
        try:
            client.delete(dedup_key)
        except Exception:
            pass
    with _dedup_guard:
        _local_dedup.pop(dedup_key, None)
