import sys
import os
import re
from datetime import datetime, timezone, date
from sqlalchemy import func, text

# Ensure project root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../")))

from backend.app.core.config import settings
from backend.app.core.database import SessionLocal, Base, engine
from backend.app.core.logging import logger
from backend.app.core.security import get_password_hash
from backend.app.models.shared.branch import Branch, User
from backend.app.models.shared.employee import Employee


def _sync_postgres_sequences(db) -> None:
    """Ensure PostgreSQL serial sequences are synced >= MAX(id) before any inserts."""
    if engine.dialect.name != "postgresql":
        return
    for tbl in ("branches", "users", "employees", "custom_designations"):
        try:
            db.execute(
                text(
                    f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), "
                    f"COALESCE((SELECT MAX(id) FROM {tbl}), 1), true)"
                )
            )
            db.commit()
        except Exception as seq_err:
            db.rollback()
            logger.debug(f"Sequence sync notice for {tbl}: {seq_err}")


def _parse_doj(raw: str) -> date:
    clean = (raw or "").strip().lstrip(",")
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(clean, fmt).date()
        except ValueError:
            continue
    return date.today()


def _department_for_designation(desig: str) -> str:
    d = (desig or "").upper()
    if "MANAGER" in d or "CHIEF EXECUTIVE" in d:
        return "Showroom Management"
    if "ACCOUNT" in d or "AUDITOR" in d:
        return "Accounts & Audit"
    if "CASHIER" in d:
        return "Cashier & Billing"
    if "MARKETING" in d or "DRIVER" in d:
        return "Marketing"
    if "GOLD SMITH" in d:
        return "Goldsmith & Workshop"
    if "TELE" in d or "RECEPTION" in d or "CRE" in d or "OFFICE" in d:
        return "Front Office & CRM"
    return "Sales & Showroom Operations"


# Complete Master Staff Roster (SIRI-* codes, Designations, DOJ, Locations)
BRANCHES_DATA = [
    {
        "code": "YELAHANKA",
        "name": "Yelahanka",
        "city": "Bangalore",
        "address": "BB Road, Near Police Station, Yelahanka, Bangalore - 560064",
        "phone": "+91 80 2856 1122",
        "email": "yelahanka@sirisamruddhigold.com",
        "description": "Main Showroom Portal, Bangalore North",
        "is_active": True,
        "legacy_prefix": "EMP-YEL-",
        "managers": [
            {"name": settings.MANAGER_1_NAME, "username": settings.MANAGER_1_USERNAME, "password": settings.MANAGER_1_PASSWORD},
            {"name": settings.MANAGER_2_NAME, "username": settings.MANAGER_2_USERNAME, "password": settings.MANAGER_2_PASSWORD},
            {"name": settings.MANAGER_3_NAME, "username": settings.MANAGER_3_USERNAME, "password": settings.MANAGER_3_PASSWORD},
            {"name": settings.MANAGER_4_NAME, "username": settings.MANAGER_4_USERNAME, "password": settings.MANAGER_4_PASSWORD},
            {"name": settings.MANAGER_5_NAME, "username": settings.MANAGER_5_USERNAME, "password": settings.MANAGER_5_PASSWORD},
            {"name": settings.MANAGER_6_NAME, "username": settings.MANAGER_6_USERNAME, "password": settings.MANAGER_6_PASSWORD},
        ],
        "employees": [
            {"code": "SIRI-01", "name": "M SHASHI KUMAR", "designation": "GENERAL MANAGER", "doj": "01/02/2023"},
            {"code": "SIRI-038", "name": "PRASHANTH C R", "designation": "CHIEF EXECUTIVE OFFICER", "doj": "01/02/2023"},
            {"code": "SIRI-02", "name": "RAGHUVEER S", "designation": "STOCK AUDITOR", "doj": "01/02/2023"},
            {"code": "SIRI-03", "name": "NARAHARI RN", "designation": "HEAD CASHIER", "doj": "01/02/2023"},
            {"code": "SIRI-04", "name": "SUJATA DARUR", "designation": "HUMAN RESOURCE MANAGER", "doj": "01/02/2023"},
            {"code": "SIRI-05", "name": "THAGGELLAPPA", "designation": "COUNTER MANAGER", "doj": "01/02/2023"},
            {"code": "SIRI-08", "name": "SHYLAJA B N", "designation": "COUNTER MANAGER", "doj": "01/02/2023"},
            {"code": "SIRI-09", "name": "USHA A C", "designation": "ACCOUNTS MANAGER", "doj": "01/02/2023"},
            {"code": "SIRI-021", "name": "SUCHITHRA", "designation": "SALES EXECUTIVE", "doj": "01/02/2023"},
            {"code": "SIRI-022", "name": "SATISH ARKSALI", "designation": "SALES EXECUTIVE", "doj": "01/02/2023"},
            {"code": "SIRI-025", "name": "SANNIRAMMA", "designation": "SALES EXECUTIVE", "doj": "03/02/2023"},
            {"code": "SIRI-035", "name": "DARSHAN A", "designation": "ACCOUNTS EXECUTIVE", "doj": "06/02/2023"},
            {"code": "SIRI-048", "name": "DILEEP H E", "designation": "ASST FLOOR MANAGER", "doj": "27-2-2023"},
            {"code": "SIRI-054", "name": "NANDINI BASAVARAJ", "designation": "SALES EXECUTIVE", "doj": "6-3-2023"},
            {"code": "SIRI-061", "name": "KANTHARAJU", "designation": "SENIOR SALES EXECUTIVE", "doj": "27-5-2023"},
            {"code": "SIRI-068", "name": "TULASI", "designation": "SALES EXECUTIVE", "doj": "2-6-2023"},
            {"code": "SIRI-069", "name": "SANGEETHA M", "designation": "RECEPTIONIST", "doj": "15-6-2023"},
            {"code": "SIRI-094", "name": "BHEEMAMMA", "designation": "TRAINEE SALES EXECUTIVE", "doj": "01/03/2024"},
            {"code": "SIRI-0107", "name": "SUNIL", "designation": "SENIOR SALES EXECUTIVE", "doj": "22-5-2024"},
            {"code": "SIRI-0109", "name": "ADARSHA", "designation": "FLOOR MANAGER", "doj": "10-6-2024"},
            {"code": "SIRI-0110", "name": "CHITHRA B", "designation": "SALES EXECUTIVE", "doj": "21-6-2024"},
            {"code": "SIRI-0113", "name": "PRAVEEN C G", "designation": "CASHIER", "doj": "22-8-2024"},
            {"code": "SIRI-043", "name": "PRASAD H R", "designation": "COUNTER MANAGER", "doj": "21-2-2023"},
            {"code": "SIRI-0116", "name": "YOGANANDAN S P", "designation": "SALES EXECUTIVE", "doj": "01/12/2024"},
            {"code": "SIRI-0129", "name": "BASAVARAJ BARADDI", "designation": "ASST FLOOR MANAGER", "doj": "7-4-2025"},
            {"code": "SIRI-0132", "name": "THEJU", "designation": "SENIOR SALES EXECUTIVE", "doj": "5-6-2025"},
            {"code": "SIRI-0134", "name": "MANJUNATH P S", "designation": "ASST FLOOR MANAGER", "doj": "1-7-2025"},
            {"code": "SIRI-0179", "name": "DEVARAJU", "designation": "SALES EXECUTIVE", "doj": "1-11-2025"},
            {"code": "SIRI-0196", "name": "RAGHU S A", "designation": "ASST MANAGER - ACCOUNTS", "doj": "02/02/2026"},
            {"code": "SIRI-0203", "name": "SINCHANA P", "designation": "TRAINEE SALES EXECUTIVE", "doj": "02/03/2026"},
            {"code": "SIRI-0204", "name": "NAGINDRAPPA", "designation": "SALES EXECUTIVE", "doj": "4-3-2026"},
            {"code": "SIRI-0211", "name": "MADHU", "designation": "SALES EXECUTIVE", "doj": "21-5-2026"},
            {"code": "SIRI-0213", "name": "MAHESWHARI", "designation": "SALES EXECUTIVE", "doj": "1-6-2026"},
            {"code": "SIRI-0216", "name": "VIJAY SARATHY P", "designation": "MARKETING MANAGER", "doj": "13-9-2026"},
            {"code": "SIRI-0219", "name": "VEDAVATHI O V", "designation": "TELE CALLER", "doj": "2-9-2026"},
            {"code": "SIRI-0221", "name": "NIKITH KUMAR", "designation": "CASHIER", "doj": "7-9-2026"},
            {"code": "SIRI-0231", "name": "RAVIKUMAR", "designation": "SALES EXECUTIVE", "doj": "7-12-2026"},
            {"code": "SIRI-0228", "name": "ABHILASH A R", "designation": "ACCOUNTS EXECUTIVE", "doj": "2-12-2026"},
            {"code": "SIRI-214", "name": "GAGAN", "designation": "SALES EXECUTIVE", "doj": "01/01/2025"},
        ],
    },
    {
        "code": "KOLAR",
        "name": "Kolar",
        "city": "Kolar",
        "address": "MG Road, Near Bus Stand, Kolar - 563101",
        "phone": "+91 8152 223344",
        "email": "kolar@sirisamruddhigold.com",
        "description": "Showroom Management Portal, Kolar District",
        "is_active": True,
        "legacy_prefix": "EMP-KOL-",
        "managers": [
            {"name": settings.KOLAR_MANAGER_1_NAME, "username": settings.KOLAR_MANAGER_1_USERNAME, "password": settings.KOLAR_MANAGER_1_PASSWORD},
            {"name": settings.KOLAR_MANAGER_2_NAME, "username": settings.KOLAR_MANAGER_2_USERNAME, "password": settings.KOLAR_MANAGER_2_PASSWORD},
            {"name": settings.KOLAR_MANAGER_3_NAME, "username": settings.KOLAR_MANAGER_3_USERNAME, "password": settings.KOLAR_MANAGER_3_PASSWORD},
            {"name": settings.KOLAR_MANAGER_4_NAME, "username": settings.KOLAR_MANAGER_4_USERNAME, "password": settings.KOLAR_MANAGER_4_PASSWORD},
        ],
        "employees": [
            {"code": "SIRI-077", "name": "PRADEEP KUMAR B N", "designation": "FLOOR MANAGER", "doj": "08/01/2024"},
            {"code": "SIRI-078", "name": "SIVA R", "designation": "ASST. MARKETING MANAGER", "doj": "08/01/2024"},
            {"code": "SIRI-079", "name": "ASLAM PASHA A", "designation": "ASST. FLOOR MANAGER", "doj": "08/01/2024"},
            {"code": "SIRI-080", "name": "SHIVAKUMAR M K", "designation": "SENIOR SALES EXECUTIVE", "doj": "08/01/2024"},
            {"code": "SIRI-082", "name": "DIVAKARA N", "designation": "SALES EXECUTIVE", "doj": "08/01/2024"},
            {"code": "SIRI-084", "name": "MANJUNATHA M M", "designation": "SALES EXECUTIVE", "doj": "08/01/2024"},
            {"code": "SIRI-085", "name": "KIRAN KUMAR S", "designation": "SALES EXECUTIVE", "doj": "08/01/2024"},
            {"code": "SIRI-090", "name": "SHASHANKA N", "designation": "SALES EXECUTIVE", "doj": "10/01/2024"},
            {"code": "SIRI-072", "name": "SANDEEP S", "designation": "COUNTER MANAGER", "doj": "1-11-2023"},
            {"code": "SIRI-096", "name": "SHRIDHAR ACHARYA", "designation": "GOLD SMITH", "doj": "11/03/2024"},
            {"code": "SIRI-0121", "name": "HARISH N", "designation": "CASHIER", "doj": "3-2-2025"},
            {"code": "SIRI-0182", "name": "N LEELAVATHI", "designation": "CRE", "doj": "10-11-2025"},
            {"code": "SIRI-0191", "name": "KALPANA", "designation": "OFFICE ASST", "doj": "1-1-2026"},
            {"code": "SIRI-0198", "name": "PUNITRAJKUMAR R", "designation": "CASHIER", "doj": "11-2-2026"},
            {"code": "SIRI-0199", "name": "SWATHI V", "designation": "SALES EXECUTIVE", "doj": "11-2-2026"},
            {"code": "SIRI-0209", "name": "H MAHESH KUMAR", "designation": "MARKETING EXECUTIVE", "doj": "18-5-2026"},
            {"code": "SIRI-0215", "name": "AMARESH", "designation": "SALES EXECUTIVE", "doj": "3-9-2026"},
            {"code": "SIRI-0225", "name": "SNEHA N", "designation": "CRE", "doj": "4-11-2026"},
            {"code": "SIRI-0224", "name": "RAJESH C", "designation": "DRIVER CUM MARKETING", "doj": "2-11-2026"},
        ],
    },
    {
        "code": "UDUPI",
        "name": "Udupi",
        "city": "Udupi",
        "address": "Kalsanka Junction, Service Bus Stand Road, Udupi - 576101",
        "phone": "+91 820 2523344",
        "email": "udupi@sirisamruddhigold.com",
        "description": "Showroom Management Portal, Coastal Karnataka",
        "is_active": True,
        "legacy_prefix": "EMP-UDU-",
        "managers": [
            {"name": settings.UDUPI_MANAGER_1_NAME, "username": settings.UDUPI_MANAGER_1_USERNAME, "password": settings.UDUPI_MANAGER_1_PASSWORD},
            {"name": settings.UDUPI_MANAGER_2_NAME, "username": settings.UDUPI_MANAGER_2_USERNAME, "password": settings.UDUPI_MANAGER_2_PASSWORD},
        ],
        "employees": [
            {"code": "SIRI-037", "name": "SANDEEPA", "designation": "TRAINEE FLOOR MANAGER", "doj": "13-2-2023"},
            {"code": "SIRI-041", "name": "JAGADEESHA ACHARYA G", "designation": "GOLD SMITH", "doj": "17/02/2023"},
            {"code": "SIRI-0118", "name": "ASHWINI KUMARI N", "designation": "SALES EXECUTIVE", "doj": "9-12-2024"},
            {"code": "SIRI-0167", "name": "PRABHAKARA K", "designation": "SR. MARKETING EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0140", "name": "RAKSHITH AMIN", "designation": "SR. SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0141", "name": "KIRAN KUMAR", "designation": "SR. SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0143", "name": "CHAITHRA", "designation": "SR. SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0160", "name": "LAVISHA", "designation": "SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0152", "name": "SWETHA R", "designation": "SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0150", "name": "VENKATESHA", "designation": "SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0154", "name": "KAVYA H R", "designation": "SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0155", "name": "GAYATHRI", "designation": "SALES EXECUTIVE", "doj": "1-10-2025"},
            {"code": "SIRI-0147", "name": "BHAGYA B R", "designation": "SR. SALES EXECUTIVE", "doj": "3-10-2025"},
            {"code": "SIRI-0148", "name": "AKSHAYA", "designation": "SR. SALES EXECUTIVE", "doj": "3-10-2025"},
            {"code": "SIRI-0210", "name": "RAGHAVENDRA S", "designation": "SALES EXECUTIVE", "doj": "18-5-2026"},
            {"code": "SIRI-0217", "name": "PRITHVIRAJU V B", "designation": "ASST FLOOR MANAGER", "doj": "13-8-2026"},
            {"code": "SIRI-0226", "name": "CHANDRAKANTHA", "designation": "SR.SALES EXECUTIVE", "doj": "2-11-2026"},
            {"code": "SIRI-0230", "name": "HARISHCHANDRA", "designation": "TRAINEE SALES EXECUTIVE", "doj": "25-11-2026"},
            {"code": "SIRI-0200", "name": "SINCHANA S", "designation": "TRAINEE SALES EXECUTIVE", "doj": "02/03/2026"},
            {"code": "SIRI-0202", "name": "VIDYASHREE", "designation": "TRAINEE SALES EXECUTIVE", "doj": "02/03/2026"},
        ],
    },
]


def _find_existing_employee(db, branch_id: int, emp_code: str, emp_name: str, legacy_prefix: str):
    """Find an existing employee by SIRI-* code, legacy EMP-* code, or full name (preserves FKs)."""
    clean_code = emp_code.strip().upper()
    clean_name = emp_name.strip().upper()

    emp = (
        db.query(Employee)
        .filter(
            Employee.branch_id == branch_id,
            func.upper(func.trim(Employee.employee_code)) == clean_code,
        )
        .first()
    )
    if emp:
        return emp

    m = re.search(r"(\d+)$", clean_code)
    if m:
        num = int(m.group(1))
        for candidate in (f"{legacy_prefix}{num:03d}", f"{legacy_prefix}{num:02d}", f"{legacy_prefix}{num}"):
            emp = (
                db.query(Employee)
                .filter(
                    Employee.branch_id == branch_id,
                    func.upper(func.trim(Employee.employee_code)) == candidate,
                )
                .first()
            )
            if emp:
                return emp

    emp = (
        db.query(Employee)
        .filter(
            Employee.branch_id == branch_id,
            func.upper(func.trim(Employee.full_name)) == clean_name,
        )
        .first()
    )
    if emp:
        return emp

    # Cross-branch fallback (e.g. SINCHANA S / VIDYASHREE moved from Yelahanka to Udupi)
    return db.query(Employee).filter(func.upper(func.trim(Employee.full_name)) == clean_name).first()


def seed_database():
    """Create tables if needed and sync branches, managers, and SIRI-* master staff roster."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        _sync_postgres_sequences(db)

        for b_data in BRANCHES_DATA:
            managers = b_data["managers"]
            employees_list = b_data["employees"]
            legacy_prefix = b_data["legacy_prefix"]

            branch = db.query(Branch).filter(func.upper(Branch.code) == b_data["code"].upper()).first()
            if not branch:
                branch = Branch(
                    code=b_data["code"],
                    name=b_data["name"],
                    city=b_data["city"],
                    address=b_data["address"],
                    phone=b_data["phone"],
                    email=b_data["email"],
                    description=b_data["description"],
                    is_active=b_data["is_active"],
                )
                db.add(branch)
                db.commit()
                db.refresh(branch)
            else:
                branch.name = b_data["name"]
                branch.city = b_data["city"]
                branch.address = b_data["address"]
                branch.phone = b_data["phone"]
                branch.email = b_data["email"]
                branch.description = b_data["description"]
                branch.is_active = b_data["is_active"]
                db.commit()
                db.refresh(branch)

            first_manager_id = None
            for m_info in managers:
                if not m_info.get("username") or not m_info.get("password"):
                    continue

                m_username = m_info["username"].strip()
                fallback_email = f"{m_username.lower()}@sirisamruddhigold.com"
                hashed_pwd = get_password_hash(m_info["password"])

                try:
                    user = (
                        db.query(User)
                        .filter(
                            (func.lower(User.username) == m_username.lower())
                            | (func.lower(User.email) == fallback_email.lower())
                        )
                        .first()
                    )

                    if not user:
                        user_kwargs = dict(
                            branch_id=branch.id,
                            username=m_username,
                            email=fallback_email,
                            full_name=m_info["name"].strip(),
                            hashed_password=hashed_pwd,
                            role="MANAGER",
                            is_active=True,
                        )
                        try:
                            user = User(**user_kwargs)
                            db.add(user)
                            db.commit()
                        except Exception:
                            db.rollback()
                            _sync_postgres_sequences(db)
                            max_user_id = db.query(func.coalesce(func.max(User.id), 0)).scalar() or 0
                            user = User(id=max_user_id + 1, **user_kwargs)
                            db.add(user)
                            db.commit()
                        db.refresh(user)
                    else:
                        user.branch_id = branch.id
                        user.full_name = m_info["name"].strip()
                        user.username = m_username
                        user.hashed_password = hashed_pwd
                        if not user.email:
                            user.email = fallback_email
                        user.role = "MANAGER"
                        user.is_active = True
                        db.commit()
                        db.refresh(user)

                    if not first_manager_id:
                        first_manager_id = user.id
                except Exception as mgr_err:
                    db.rollback()
                    logger.warning(f"Manager seed notice for {m_username}: {mgr_err}")

            for emp_item in employees_list:
                emp_code = emp_item["code"].strip().upper()
                emp_name = emp_item["name"].strip()
                designation = emp_item["designation"].strip()
                department = _department_for_designation(designation)
                doj = _parse_doj(emp_item.get("doj", ""))

                try:
                    employee = _find_existing_employee(db, branch.id, emp_code, emp_name, legacy_prefix)
                    if not employee:
                        employee = Employee(
                            branch_id=branch.id,
                            manager_id=first_manager_id,
                            employee_code=emp_code,
                            full_name=emp_name,
                            phone="",
                            email=None,
                            designation=designation,
                            department=department,
                            date_of_joining=doj,
                            status="active",
                            is_outdoor_marketing_employee="MARKETING" in designation.upper(),
                            notes=f"Staff member [{emp_code}] for {branch.name} showroom.",
                        )
                        db.add(employee)
                        db.commit()
                    else:
                        employee.branch_id = branch.id
                        employee.employee_code = emp_code
                        employee.full_name = emp_name
                        employee.designation = designation
                        employee.department = department
                        employee.date_of_joining = doj
                        if not employee.manager_id and first_manager_id:
                            employee.manager_id = first_manager_id
                        db.commit()
                except Exception as emp_err:
                    db.rollback()
                    logger.warning(f"Employee seed notice for {emp_code} ({emp_name}): {emp_err}")

        # Convert any remaining legacy EMP-YEL-*/EMP-KOL-*/EMP-UDU-* rows to SIRI-* and keep non-manager staff active
        legacy_rows = db.query(Employee).filter(
            (Employee.employee_code.like("EMP-YEL-%"))
            | (Employee.employee_code.like("EMP-KOL-%"))
            | (Employee.employee_code.like("EMP-UDU-%"))
        ).all()
        for leg in legacy_rows:
            try:
                m = re.search(r"(\d+)$", leg.employee_code or "")
                candidate = f"SIRI-{int(m.group(1)):02d}" if m else f"SIRI-L{leg.id}"
                exists = db.query(Employee).filter(
                    Employee.branch_id == leg.branch_id,
                    func.upper(Employee.employee_code) == candidate,
                    Employee.id != leg.id,
                ).first()
                if exists:
                    candidate = f"SIRI-L{leg.id}"
                leg.employee_code = candidate
                if "manager" not in (leg.designation or "").lower():
                    leg.status = "active"
                db.commit()
            except Exception as leg_err:
                db.rollback()
                logger.warning(f"Legacy conversion notice for {leg.employee_code}: {leg_err}")

        # Remove legacy manager row for SHIVAKUMAR1234 if present (moved to Sales Executive SIRI-080)
        try:
            legacy_shiva = db.query(User).filter(
                User.username == "SHIVAKUMAR1234",
                User.role == "MANAGER",
            ).first()
            if legacy_shiva:
                db.delete(legacy_shiva)
                db.commit()
        except Exception:
            db.rollback()

        # Ensure converted old employees (non-manager) remain active in login list
        converted_old_codes = [
            "SIRI-214", "SIRI-218", "SIRI-201", "SIRI-208", "SIRI-178",
            "SIRI-183", "SIRI-186", "SIRI-189", "SIRI-144", "SIRI-151",
            "SIRI-158", "SIRI-163", "SIRI-165",
        ]
        for old_emp in db.query(Employee).filter(Employee.employee_code.in_(converted_old_codes)).all():
            if "manager" not in (old_emp.designation or "").lower():
                old_emp.status = "active"
        db.commit()

        print("[SUCCESS] Master SIRI-* staff roster and managers synced safely.")
    except Exception as e:
        print(f"[ERROR] Error during seeding: {e}")
        db.rollback()
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
