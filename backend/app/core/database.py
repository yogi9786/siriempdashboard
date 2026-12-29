import logging
from sqlalchemy import create_engine, text, inspect, event
from sqlalchemy.orm import declarative_base, sessionmaker
from backend.app.core.config import settings

logger = logging.getLogger("database")

def create_db_engine():
    """Create a database engine with PostgreSQL support and graceful SQLite fallback."""
    db_url = settings.DATABASE_URL
    connect_args = {}
    
    if db_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False, "timeout": 60}
        return create_engine(
            db_url,
            connect_args=connect_args,
            echo=(settings.ENVIRONMENT == "development" and settings.LOG_LEVEL == "DEBUG"),
            future=True,
        )
    
    # PostgreSQL configuration
    try:
        engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=20,
            max_overflow=40,
            pool_timeout=30,
            pool_recycle=1800,
            connect_args={
                "connect_timeout": 10,
                "keepalives": 1,
                "keepalives_idle": 30,
                "keepalives_interval": 10,
                "keepalives_count": 5,
            },
            echo=(settings.ENVIRONMENT == "development" and settings.LOG_LEVEL == "DEBUG"),
            future=True,
        )

        @event.listens_for(engine, "connect")
        def _set_pg_statement_timeout(dbapi_conn, _conn_record):
            try:
                cur = dbapi_conn.cursor()
                cur.execute("SET statement_timeout = 30000")
                cur.close()
            except Exception:
                pass
        # Verify connection and ensure dedicated schema & users table exist
        with engine.connect() as conn:
            if "postgresql" in str(engine.url):
                conn.execute(text("CREATE SCHEMA IF NOT EXISTS siridashboard;"))
                conn.execute(text("SET search_path TO siridashboard;"))
                # Pre-create dedicated siridashboard.users with auto-increment SERIAL id
                # This guarantees isolation from any public.users table created by other projects
                conn.execute(text("""
                    CREATE TABLE IF NOT EXISTS siridashboard.users (
                        id SERIAL PRIMARY KEY,
                        branch_id INTEGER,
                        email VARCHAR(100) UNIQUE,
                        username VARCHAR(100) UNIQUE NOT NULL,
                        manager_code VARCHAR(50),
                        hashed_password VARCHAR(255) NOT NULL,
                        full_name VARCHAR(100) NOT NULL,
                        role VARCHAR(50) NOT NULL DEFAULT 'MANAGER',
                        is_active BOOLEAN NOT NULL DEFAULT TRUE,
                        last_login TIMESTAMP WITH TIME ZONE,
                        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
                    );
                """))
                conn.commit()
            conn.execute(text("SELECT 1"))
        logger.info(f"Connected successfully to PostgreSQL database: {db_url}")
        return engine
    except Exception as e:
        logger.warning(f"PostgreSQL connection failed ({e}). Falling back to SQLite database at {settings.SQLITE_FALLBACK_URL}...")
        fallback_url = getattr(settings, "SQLITE_FALLBACK_URL", "sqlite:///./database.db")
        return create_engine(
            fallback_url,
            connect_args={"check_same_thread": False, "timeout": 60},
            echo=False,
            future=True,
        )

engine = create_db_engine()

# Connection listener: WAL mode for SQLite, dedicated siridashboard search_path for PostgreSQL
@event.listens_for(engine, "connect")
def set_connection_pragmas(dbapi_connection, connection_record):
    if "sqlite" in str(engine.url):
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.close()
        except Exception:
            pass
    elif "postgresql" in str(engine.url):
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("SET search_path TO siridashboard")
            cursor.close()
        except Exception:
            pass

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def auto_migrate_db_schema():
    """
    Automatically inspects database tables against Base metadata models and
    adds any missing columns dynamically. Prevents schema mismatch errors
    between SQLite and PostgreSQL.
    """
    # Import all models to ensure metadata is populated
    from backend.app.models.shared.branch import Branch, User
    from backend.app.models.shared.employee import Employee
    from backend.app.models.shared.activity import CustomerActivity, SchemeRecord, EmployeeFormMedia, GoogleReview, VideoReview, AttireRecord, EmployeeCallLog, SchemePaymentReminder
    from backend.app.models.manager_dashboard.outdoor_marketing import OutdoorMarketingArea, OutdoorMarketingDuty, OutdoorMarketingCustomer, OutdoorMarketingScheme, OutdoorMarketingActivity
    from backend.app.models.admin_dashboard.audit import AuditLog
    from backend.app.models.manager_dashboard.attendance import EmployeeAttendance
    from backend.app.models.shared.feedback import CustomerFeedback
    from backend.app.models.shared.whatsapp import WhatsAppTemplate, WhatsAppMessageLog
    from backend.app.models.hr_dashboard.hr import EmployeePaySlip, EmployeeLeaveRequest
    from backend.app.models.shared.product import StockProduct
    from backend.app.models.shared.feedback_form import CustomerFeedbackFormLink, CustomerFeedbackFormResponse
    from backend.app.models.telecaller_dashboard.telecaller import TelecallerCallRecord

    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)

    with engine.connect() as conn:
        # If SQLite, check if users.branch_id or users.email has NOT NULL constraint and fix it
        if engine.dialect.name == "sqlite" and "users" in inspector.get_table_names():
            try:
                user_cols = inspector.get_columns("users")
                branch_col = next((c for c in user_cols if c['name'].lower() == 'branch_id'), None)
                email_col = next((c for c in user_cols if c['name'].lower() == 'email'), None)
                
                needs_fix = False
                if branch_col and not branch_col.get('nullable', True):
                    needs_fix = True
                if email_col and not email_col.get('nullable', True):
                    needs_fix = True

                if needs_fix:
                    logger.info("Fixing SQLite users table constraints (making branch_id & email nullable)...")
                    conn.execute(text("PRAGMA foreign_keys = OFF"))
                    conn.execute(text("""
                        CREATE TABLE IF NOT EXISTS users_temp_fix (
                            id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
                            branch_id INTEGER,
                            email VARCHAR(100),
                            username VARCHAR(100) NOT NULL,
                            hashed_password VARCHAR(255) NOT NULL,
                            full_name VARCHAR(100) NOT NULL,
                            role VARCHAR(50) NOT NULL DEFAULT 'MANAGER',
                            is_active BOOLEAN NOT NULL DEFAULT 1,
                            last_login DATETIME,
                            created_at DATETIME NOT NULL,
                            updated_at DATETIME NOT NULL,
                            FOREIGN KEY(branch_id) REFERENCES branches (id)
                        )
                    """))
                    conn.execute(text("""
                        INSERT INTO users_temp_fix (id, branch_id, email, username, hashed_password, full_name, role, is_active, last_login, created_at, updated_at)
                        SELECT id, branch_id, email, username, hashed_password, full_name, role, is_active, last_login, created_at, updated_at FROM users
                    """))
                    conn.execute(text("DROP TABLE users"))
                    conn.execute(text("ALTER TABLE users_temp_fix RENAME TO users"))
                    conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)"))
                    conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)"))
                    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_users_branch_id ON users (branch_id)"))
                    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_users_id ON users (id)"))
                    conn.execute(text("PRAGMA foreign_keys = ON"))
                    conn.commit()
                    logger.info("Successfully updated users table in SQLite (branch_id & email nullable).")
            except Exception as e:
                logger.warning(f"Note on SQLite users schema fix: {e}")

        for table_name, table in Base.metadata.tables.items():
            if table_name in inspector.get_table_names():
                existing_cols = {c['name'].lower() for c in inspector.get_columns(table_name)}
                for col in table.columns:
                    if col.name.lower() not in existing_cols:
                        col_type = col.type.compile(engine.dialect)
                        default_clause = ""
                        if col.default is not None and getattr(col.default, "is_scalar", False):
                            val = col.default.arg
                            if isinstance(val, bool):
                                default_clause = f" DEFAULT {'TRUE' if val else 'FALSE'}"
                        logger.info(f"Auto-migrating missing column {col.name} ({col_type}{default_clause}) to table {table_name}")
                        try:
                            conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type}{default_clause}"))
                            conn.commit()
                        except Exception as e:
                            logger.warning(f"Column migration warning for {table_name}.{col.name}: {e}")

        # Ensure employee 214 / EMP-YEL-214 (GAGAN) exists and is active Sales Executive in Yelahanka roster
        # and deduplicate THAGGELLAPPA (keep EMP-YEL-005, remove 219/EMP-YEL-219) and SUCHITHRA (keep EMP-YEL-021, remove 215/EMP-YEL-215)
        try:
            from sqlalchemy import inspect as sa_inspect

            conn.execute(text(
                "UPDATE employees SET full_name = 'GAGAN', status = 'active' "
                "WHERE id = 214 OR employee_code = 'EMP-YEL-214'"
            ))

            def _dedupe_employee_group(canonical_code: str, where_clause: str, dup_id_hint: int) -> None:
                rows = conn.execute(
                    text(
                        f"SELECT id, employee_code FROM employees WHERE {where_clause} ORDER BY id ASC"
                    )
                ).fetchall()
                if len(rows) >= 2:
                    keep_row = next(
                        (r for r in rows if (r[1] or "").upper() == canonical_code and r[0] != dup_id_hint),
                        None,
                    ) or next(
                        (r for r in rows if (r[1] or "").upper() == canonical_code),
                        None,
                    ) or next(
                        (r for r in rows if r[0] != dup_id_hint),
                        rows[0],
                    )
                    keep_id = keep_row[0]
                    dup_ids = [r[0] for r in rows if r[0] != keep_id]
                    if dup_ids:
                        insp = sa_inspect(conn)
                        fk_updates = []
                        for tbl in insp.get_table_names():
                            if tbl == "employees":
                                continue
                            for fk in insp.get_foreign_keys(tbl):
                                if fk.get("referred_table") == "employees":
                                    for col in fk.get("constrained_columns", []):
                                        fk_updates.append((tbl, col))
                        for d_id in dup_ids:
                            for tbl, col in fk_updates:
                                conn.execute(
                                    text(f'UPDATE "{tbl}" SET "{col}" = :keep_id WHERE "{col}" = :dup_id'),
                                    {"keep_id": keep_id, "dup_id": d_id},
                                )
                            conn.execute(text("DELETE FROM employees WHERE id = :dup_id"), {"dup_id": d_id})
                    conn.execute(
                        text("UPDATE employees SET employee_code = :code WHERE id = :keep_id AND employee_code != :code"),
                        {"code": canonical_code, "keep_id": keep_id},
                    )
                elif len(rows) == 1:
                    only_id, only_code = rows[0][0], (rows[0][1] or "").upper()
                    if only_code != canonical_code:
                        conn.execute(
                            text("UPDATE employees SET employee_code = :code WHERE id = :id"),
                            {"code": canonical_code, "id": only_id},
                        )

            _dedupe_employee_group(
                "EMP-YEL-005",
                "UPPER(full_name) IN ('THAGGELLAPPA', 'THAGELLAPPA') OR employee_code = 'EMP-YEL-219' OR (id = 219 AND UPPER(full_name) LIKE '%THAG%')",
                219,
            )
            _dedupe_employee_group(
                "EMP-YEL-021",
                "UPPER(full_name) = 'SUCHITHRA' OR employee_code = 'EMP-YEL-215' OR (id = 215 AND UPPER(full_name) LIKE '%SUCHITHRA%')",
                215,
            )
            yel_row = conn.execute(text("SELECT id FROM branches WHERE UPPER(code) = 'YELAHANKA' LIMIT 1")).fetchone()
            if yel_row:
                yel_id = yel_row[0]
                staff_cnt = conn.execute(text("SELECT COUNT(*) FROM employees WHERE branch_id = :bid"), {"bid": yel_id}).scalar() or 0
                has_214 = conn.execute(text("SELECT 1 FROM employees WHERE employee_code = 'EMP-YEL-214' LIMIT 1")).fetchone()
                if staff_cnt >= 10 and not has_214:
                    mgr_row = conn.execute(
                        text("SELECT id FROM users WHERE branch_id = :bid AND role = 'MANAGER' ORDER BY id ASC LIMIT 1"),
                        {"bid": yel_id},
                    ).fetchone()
                    conn.execute(
                        text(
                            "INSERT INTO employees (branch_id, manager_id, employee_code, full_name, phone, designation, department, date_of_joining, status, notes, is_outdoor_marketing_employee, created_at, updated_at) "
                            "VALUES (:bid, :mid, 'EMP-YEL-214', 'GAGAN', '', 'Sales Executive', 'Sales & Showroom Operations', CURRENT_DATE, 'active', 'Staff member [EMP-YEL-214] for Yelahanka showroom.', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
                        ),
                        {"bid": yel_id, "mid": mgr_row[0] if mgr_row else None},
                    )
            conn.commit()
        except Exception as e:
            logger.debug(f"Employee Gagan sync notice: {e}")


def commit_or_rollback(db, detail: str = "Database transaction failed.") -> None:
    """Commit the current transaction (retrying transient lock contention) or roll back and raise HTTPException."""
    import time
    from fastapi import HTTPException, status as http_status
    from sqlalchemy.exc import OperationalError

    max_attempts = 3
    for attempt in range(max_attempts):
        try:
            db.commit()
            return
        except HTTPException:
            db.rollback()
            raise
        except OperationalError as op_exc:
            msg = str(op_exc).lower()
            is_transient = "locked" in msg or "busy" in msg or "deadlock" in msg
            if is_transient and attempt < max_attempts - 1:
                time.sleep(0.05 * (attempt + 1))
                continue
            db.rollback()
            logger.error(f"Database commit failed ({detail}): {op_exc}")
            raise HTTPException(
                status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=detail,
            )
        except Exception as exc:
            db.rollback()
            logger.error(f"Database commit failed ({detail}): {exc}")
            raise HTTPException(
                status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=detail,
            )


def get_db():
    """Dependency generator for database sessions with automatic commit/rollback/close."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
