import gzip
import logging
import os
import shutil
import sqlite3
import subprocess
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

from backend.app.core.config import settings

logger = logging.getLogger("backup_service")


def get_backup_dir() -> Path:
    configured = getattr(settings, "BACKUP_DIR", None)
    if configured and str(configured).strip():
        p = Path(str(configured).strip())
    elif os.name != "nt" and Path("/var/backups").exists():
        p = Path("/var/backups/siriempdashboard")
    else:
        root_dir = Path(__file__).resolve().parent.parent.parent.parent
        p = root_dir / "backups"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _prune_old_backups(backup_dir: Path, retention_days: int) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
    removed = 0
    for f in backup_dir.iterdir():
        if not f.is_file():
            continue
        if not (f.name.endswith(".sql.gz") or f.name.endswith(".db.gz")):
            continue
        mtime = datetime.fromtimestamp(f.stat().st_mtime, tz=timezone.utc)
        if mtime < cutoff:
            try:
                f.unlink()
                removed += 1
            except Exception as exc:
                logger.warning(f"[Backup] Failed to remove old backup {f}: {exc}")
    return removed


def _upload_to_gdrive_rclone(file_path: Path, retention_days: int) -> Dict[str, Any]:
    remote = (getattr(settings, "GDRIVE_RCLONE_REMOTE", None) or "").strip().rstrip("/")
    if not remote:
        return {"gdrive_enabled": False}
    try:
        up = subprocess.run(
            ["rclone", "copy", str(file_path), f"{remote}/"],
            capture_output=True,
            check=False,
            timeout=300,
        )
        if up.returncode != 0:
            err = up.stderr.decode("utf-8", errors="ignore").strip()
            logger.warning(f"[Backup] Google Drive upload failed: {err}")
            return {"gdrive_enabled": True, "gdrive_uploaded": False, "gdrive_error": err}
        subprocess.run(
            ["rclone", "delete", f"{remote}/", "--min-age", f"{retention_days}d"],
            capture_output=True,
            check=False,
            timeout=120,
        )
        logger.info(f"[Backup] Uploaded {file_path.name} to Google Drive ({remote}/)")
        return {"gdrive_enabled": True, "gdrive_uploaded": True, "gdrive_remote": remote}
    except FileNotFoundError:
        msg = "rclone binary not found on PATH."
        logger.warning(f"[Backup] {msg}")
        return {"gdrive_enabled": True, "gdrive_uploaded": False, "gdrive_error": msg}
    except Exception as exc:
        logger.warning(f"[Backup] Google Drive upload error: {exc}")
        return {"gdrive_enabled": True, "gdrive_uploaded": False, "gdrive_error": str(exc)}


def run_database_backup() -> Dict[str, Any]:
    """
    Creates a compressed daily backup (.sql.gz for PostgreSQL, .db.gz for SQLite)
    and prunes backups older than BACKUP_RETENTION_DAYS.
    """
    backup_dir = get_backup_dir()
    retention_days = int(getattr(settings, "BACKUP_RETENTION_DAYS", 30) or 30)
    timestamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    db_url = (getattr(settings, "DATABASE_URL", "") or "").strip()

    if db_url.startswith("postgresql") or db_url.startswith("postgres"):
        clean_url = (
            db_url.replace("postgresql+psycopg2://", "postgresql://")
            .replace("postgres+psycopg2://", "postgres://")
        )
        parsed = urllib.parse.urlparse(clean_url)
        qs = urllib.parse.parse_qs(parsed.query)
        schema = ""
        for opt in qs.get("options", []):
            if "search_path=" in opt:
                schema = opt.split("search_path=")[-1].split(",")[0].strip()

        db_name = parsed.path.lstrip("/") or "sirisamruddhi"
        host = parsed.hostname or "localhost"
        port = str(parsed.port or 5432)
        user = urllib.parse.unquote(parsed.username or "postgres")
        password = urllib.parse.unquote(parsed.password or "")

        out_path = backup_dir / f"{db_name}_{timestamp}.sql.gz"
        tmp_path = backup_dir / f"{db_name}_{timestamp}.sql.gz.tmp"

        cmd = ["pg_dump", "-h", host, "-p", port, "-U", user, "--no-owner", "--no-acl"]
        if schema:
            cmd.extend(["--schema", schema])
        cmd.append(db_name)

        env = os.environ.copy()
        if password:
            env["PGPASSWORD"] = password

        try:
            proc = subprocess.run(cmd, env=env, capture_output=True, check=False, timeout=300)
            if proc.returncode != 0:
                err_txt = proc.stderr.decode("utf-8", errors="ignore").strip()
                logger.error(f"[Backup] pg_dump failed: {err_txt}")
                return {"success": False, "engine": "postgresql", "error": err_txt or "pg_dump failed"}
            with gzip.open(tmp_path, "wb") as gz:
                gz.write(proc.stdout)
            tmp_path.replace(out_path)
            pruned = _prune_old_backups(backup_dir, retention_days)
            size_bytes = out_path.stat().st_size
            logger.info(f"[Backup] PostgreSQL backup saved to {out_path} ({size_bytes} bytes), pruned {pruned} old file(s).")
            gdrive_info = _upload_to_gdrive_rclone(out_path, retention_days)
            return {
                "success": True,
                "engine": "postgresql",
                "file": str(out_path),
                "filename": out_path.name,
                "size_bytes": size_bytes,
                "pruned": pruned,
                **gdrive_info,
            }
        except FileNotFoundError:
            msg = "pg_dump binary not found on PATH."
            logger.error(f"[Backup] {msg}")
            return {"success": False, "engine": "postgresql", "error": msg}
        except Exception as exc:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            logger.error(f"[Backup] Unexpected PostgreSQL backup error: {exc}")
            return {"success": False, "engine": "postgresql", "error": str(exc)}

    # SQLite fallback backup
    sqlite_url = (getattr(settings, "SQLITE_FALLBACK_URL", "") or "").replace("sqlite:///", "")
    sqlite_path = Path(sqlite_url)
    if not sqlite_path.exists():
        return {"success": False, "engine": "sqlite", "error": f"SQLite file not found: {sqlite_path}"}

    out_path = backup_dir / f"sqlite_{timestamp}.db.gz"
    tmp_db = backup_dir / f"sqlite_{timestamp}.db.tmp"
    tmp_gz = backup_dir / f"sqlite_{timestamp}.db.gz.tmp"
    try:
        src = sqlite3.connect(str(sqlite_path))
        dst = sqlite3.connect(str(tmp_db))
        with dst:
            src.backup(dst)
        dst.close()
        src.close()

        with open(tmp_db, "rb") as f_in, gzip.open(tmp_gz, "wb") as f_out:
            shutil.copyfileobj(f_in, f_out)
        tmp_db.unlink(missing_ok=True)
        tmp_gz.replace(out_path)
        pruned = _prune_old_backups(backup_dir, retention_days)
        size_bytes = out_path.stat().st_size
        logger.info(f"[Backup] SQLite backup saved to {out_path} ({size_bytes} bytes), pruned {pruned} old file(s).")
        gdrive_info = _upload_to_gdrive_rclone(out_path, retention_days)
        return {
            "success": True,
            "engine": "sqlite",
            "file": str(out_path),
            "filename": out_path.name,
            "size_bytes": size_bytes,
            "pruned": pruned,
            **gdrive_info,
        }
    except Exception as exc:
        tmp_db.unlink(missing_ok=True)
        tmp_gz.unlink(missing_ok=True)
        logger.error(f"[Backup] SQLite backup error: {exc}")
        return {"success": False, "engine": "sqlite", "error": str(exc)}


def has_todays_backup() -> bool:
    backup_dir = get_backup_dir()
    today_prefix = datetime.now().strftime("%Y-%m-%d")
    return any(
        f.is_file()
        and (f.name.endswith(".sql.gz") or f.name.endswith(".db.gz"))
        and today_prefix in f.name
        for f in backup_dir.iterdir()
    )


def list_backups() -> List[Dict[str, Any]]:
    backup_dir = get_backup_dir()
    items: List[Dict[str, Any]] = []
    for f in sorted(backup_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if f.is_file() and (f.name.endswith(".sql.gz") or f.name.endswith(".db.gz")):
            st = f.stat()
            items.append({
                "filename": f.name,
                "size_bytes": st.st_size,
                "created_at": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
            })
    return items
