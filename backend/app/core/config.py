import os
import sys
from typing import List, Union, Optional
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_root_dir = os.path.dirname(_base_dir)

_possible_env_files = [
    os.path.join(_base_dir, ".env"),
    os.path.join(_base_dir, "env"),
    os.path.join(_root_dir, ".env"),
    os.path.join(_root_dir, "env"),
    ".env",
    "backend/.env",
    "env",
    "backend/env",
]
_env_files_to_load = [f for f in _possible_env_files if os.path.exists(f)] or [os.path.join(_base_dir, ".env")]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=tuple(_env_files_to_load),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Siri Samruddhi Gold Palace Management Dashboard"
    ENVIRONMENT: str = "production"
    LOG_LEVEL: str = "INFO"

    # Database
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/siridashboard"
    SQLITE_FALLBACK_URL: str = f"sqlite:///{os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), 'database.db').replace('\\', '/')}"

    # JWT Authentication & Token Security
    JWT_SECRET_KEY: str = "siri_samruddhi_super_secret_jwt_key_gold_palace_2026_change_in_prod"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 2880  # Token valid for at least 2 days (48 hours = 2880 mins)
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7     # Long-lived refresh token (7 days)

    # CORS Configuration
    CORS_ORIGINS: Union[str, List[str]] = (
        "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:3000,"
        "http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175,http://127.0.0.1:3000"
    )

    @field_validator("CORS_ORIGINS", mode="after")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    @field_validator("SQLITE_FALLBACK_URL", mode="after")
    @classmethod
    def assemble_sqlite_url(cls, v: str) -> str:
        if v.startswith("sqlite:///./") or v == "sqlite:///database.db":
            root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
            rel = v.replace("sqlite:///./", "").replace("sqlite:///", "")
            return f"sqlite:///{os.path.join(root, rel).replace('\\', '/')}"
        return v

    # Media / File Uploads
    MEDIA_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # Daily Database Backups
    BACKUP_ENABLED: bool = True
    BACKUP_DIR: Optional[str] = None
    BACKUP_RETENTION_DAYS: int = 30
    BACKUP_HOUR_LOCAL: int = 2
    GDRIVE_RCLONE_REMOTE: Optional[str] = None

    # Redis & Distributed Caching / Locking (Optional; falls back to in-memory)
    REDIS_URL: Optional[str] = None
    CACHE_TTL_SECONDS: int = 25
    CACHE_KEY_PREFIX: str = "siridash:"

    # =========================================================================
    # AiSensy WhatsApp Configuration & Outcome Status Templates
    # =========================================================================
    AISENSY_API_KEY: str = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjY5NGU2ZWFmNTc4MjAwMWJjNzI1MDk4YiIsIm5hbWUiOiJTSVJJU0FNUlVEREhJIEdPTEQgUEFMQUNFIFBSSVZBVEUgTElNSVRFRCIsImFwcE5hbWUiOiJBaVNlbnN5IiwiY2xpZW50SWQiOiI2OTRlNmVhZjU3ODIwMDFiYzcyNTA5ODQiLCJhY3RpdmVQbGFuIjoiUFJPX1lFQVJMWSIsImlhdCI6MTc4ODQyMzEwNn0.FjmToVxVRb5Xs5EWsTOPObAn8o2vOAVehl71CDlRvnU"
    AISENSY_BASE_URL: str = "https://backend.aisensy.com"
    AISENSY_API_URL: Optional[str] = None
    AISENSY_AUTO_SEND_ON_SAVE: bool = True
    AISENSY_SEND_TEMPLATE_PARAMS: bool = False  # Set to True only if templates have {{1}}, {{2}} placeholders

    # 5 Customer Outcome Status Campaign & Template Names
    AISENSY_CAMPAIGN_SOLD: str = "sold-camp"
    AISENSY_TEMPLATE_SOLD: str = "customer_purchase_thank_you"
    AISENSY_CAMPAIGN_ADVANCE_PAID: str = "advancepaid-camp"
    AISENSY_TEMPLATE_ADVANCE_PAID: str = "advance_paid_confirmation"

    AISENSY_CAMPAIGN_EXCHANGE: str = "Exchangejwellery"
    AISENSY_TEMPLATE_EXCHANGE: str = "jewellery_exchange_thank_you"

    AISENSY_CAMPAIGN_IN_HOLD: str = "Holdcamp"
    AISENSY_TEMPLATE_IN_HOLD: str = "jewellery_hold_reminder"

    AISENSY_CAMPAIGN_WALKIN: str = "Thankyouforvisiting"
    AISENSY_TEMPLATE_WALKIN: str = "thank_you_for_visiting"

    AISENSY_CAMPAIGN_LOST: str = "Thankyouforvisiting"
    AISENSY_TEMPLATE_LOST: str = "thank_you_for_visiting"

    AISENSY_CAMPAIGN_OUTDOOR: str = "outdoor-camp"
    AISENSY_TEMPLATE_OUTDOOR: str = "outdoor_lead_outreach"

    AISENSY_CAMPAIGN_FEEDBACK: str = "feedbackform"
    AISENSY_API_KEY_FEEDBACK: Optional[str] = None
    AISENSY_FEEDBACK_DELAY_HOURS: float = 12.0
    FRONTEND_BASE_URL: str = "https://ssgpdashboard.in"

    # Optional Per-Campaign API Keys
    AISENSY_API_KEY_SOLD: Optional[str] = None
    AISENSY_API_KEY_ADVANCE_PAID: Optional[str] = None
    AISENSY_API_KEY_EXCHANGE: Optional[str] = None
    AISENSY_API_KEY_IN_HOLD: Optional[str] = None
    AISENSY_API_KEY_WALKIN: Optional[str] = None
    AISENSY_API_KEY_LOST: Optional[str] = None
    AISENSY_API_KEY_OUTDOOR: Optional[str] = None

    # Media URLs for templates with image/media headers
    AISENSY_DEFAULT_MEDIA_URL: str = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/3fed3ccc-ace0-4842-819d-f6bc7955a9be_Thank you for visiting.png"
    AISENSY_MEDIA_URL: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/3fed3ccc-ace0-4842-819d-f6bc7955a9be_Thank you for visiting.png"
    AISENSY_MEDIA_URL_SOLD: str = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/148ca827-fc11-4b78-9c4f-b224dc3a4e09_purchase.png"
    AISENSY_MEDIA_URL_ADVANCE_PAID: Optional[str] = None
    AISENSY_MEDIA_URL_EXCHANGE: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/ce4c3082-ffa1-4bc9-8962-0e3a53823d4f_exchangejwellery.png"
    AISENSY_MEDIA_URL_IN_HOLD: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/ad1d7745-d1a5-4b43-8054-08aef85fa48d_hold jwellery.png"
    AISENSY_MEDIA_URL_WALKIN: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/3fed3ccc-ace0-4842-819d-f6bc7955a9be_Thank you for visiting.png"
    AISENSY_MEDIA_URL_LOST: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/3fed3ccc-ace0-4842-819d-f6bc7955a9be_Thank you for visiting.png"
    AISENSY_MEDIA_URL_OUTDOOR: Optional[str] = "https://d3jt6ku4g6z5l8.cloudfront.net/IMAGE/694e6eaf5782001bc725098b/3fed3ccc-ace0-4842-819d-f6bc7955a9be_Thank you for visiting.png"

    # =========================================================================
    # Super Admin Authentication (ENV-Configured Identity — ZERO Database Storage)
    # =========================================================================
    ADMIN_EMAIL: str = "admin@sirisamruddhigold.com"
    ADMIN_PASSWORD_HASH: str = "$2b$12$27XfFp20Muke1gaOhT3Cnu2VaImTwDGQOev9zVdR8PcjlhdnwB9Sm"
    ADMIN_NAME: str = "Super Administrator"

    # Yelahanka Manager Accounts (Unique Names & Strong Passwords)
    MANAGER_1_NAME: str = "ADARSHA"
    MANAGER_1_USERNAME: str = "ADARSHA1234"
    MANAGER_1_PASSWORD: str = "ADARSHA@siri1234"

    MANAGER_2_NAME: str = "DILEEP H E"
    MANAGER_2_USERNAME: str = "DILEEP4321"
    MANAGER_2_PASSWORD: str = "DILEEP@siri4321"

    MANAGER_3_NAME: str = "BASAVARAJ BARADDI"
    MANAGER_3_USERNAME: str = "BASAVARAJ1234"
    MANAGER_3_PASSWORD: str = "BASAVARAJ@siri4567"

    MANAGER_4_NAME: str = "MANJUNATH P S"
    MANAGER_4_USERNAME: str = "MANJUNATH7654"
    MANAGER_4_PASSWORD: str = "MANJUNATH@siri4567"

    MANAGER_5_NAME: str = "VIJAY SARATHY"
    MANAGER_5_USERNAME: str = "VIJAY0987"
    MANAGER_5_PASSWORD: str = "VIJAY@siri7890"

    MANAGER_6_NAME: str = "GAGAN"
    MANAGER_6_USERNAME: str = "GAGAN1234"
    MANAGER_6_PASSWORD: str = "Gagan@siri1234"
    # Kolar Manager Accounts (Unique Names & Strong Passwords)
    KOLAR_MANAGER_1_NAME: str = "PRADEEP KUMAR B N"
    KOLAR_MANAGER_1_USERNAME: str = "PRADEEP1234"
    KOLAR_MANAGER_1_PASSWORD: str = "PRADEEP@siri1234"

    KOLAR_MANAGER_2_NAME: str = "ASLAM PASHA A"
    KOLAR_MANAGER_2_USERNAME: str = "ASLAM1234"
    KOLAR_MANAGER_2_PASSWORD: str = "ASLAM@siri1234"

    KOLAR_MANAGER_3_NAME: str = "SIVA R"
    KOLAR_MANAGER_3_USERNAME: str = "SIVA1234"
    KOLAR_MANAGER_3_PASSWORD: str = "SIVA@siri1234"

    KOLAR_MANAGER_4_NAME: str = "SANDEEP S"
    KOLAR_MANAGER_4_USERNAME: str = "SANDEEP1234"
    KOLAR_MANAGER_4_PASSWORD: str = "SANDEEP@siri1234"

    # Udupi Manager Accounts (Unique Names & Strong Passwords)
    UDUPI_MANAGER_1_NAME: str = "SANDEEPA"
    UDUPI_MANAGER_1_USERNAME: str = "SANDEEPA1234"
    UDUPI_MANAGER_1_PASSWORD: str = "SANDEEPA@siri1234"

    UDUPI_MANAGER_2_NAME: str = "PRITHVIRAJ"
    UDUPI_MANAGER_2_USERNAME: str = "PRITHVIRAJ1234"
    UDUPI_MANAGER_2_PASSWORD: str = "PRITHVIRAJ@siri1234"

    # HR Account Credentials
    HR_NAME: str = "HR Manager"
    HR_USERNAME: str = "hr_admin"
    HR_PASSWORD: str = "hr_siri_2026"

    # Telecaller Portal (ENV-Configured Identity)
    TELECALLER_NAME: str = "Telecaller Executive"
    TELECALLER_USERNAME: str = "telecaller_siri"
    TELECALLER_PASSWORD: str = "telecaller@siri2026"

    # Developer Portal (ENV-Configured Identity)
    DEVELOPER_NAME: str = "Developer Admin"
    DEVELOPER_USERNAME: str = "developer_siri"
    DEVELOPER_PASSWORD: str = "dev@siri2026"

    # Billing Team External API
    BILLING_API_BASE_URL: str = "http://106.51.74.166:92"
    BILLING_API_USERNAME: str = "1"
    BILLING_API_PASSWORD: str = "1"

    # Brevo Transactional Email (Verification & Password Reset)
    BREVO_API_KEY: str = ""
    BREVO_SENDER_EMAIL: str = "ssgphost@gmail.com"
    BREVO_SENDER_NAME: str = "SIRISAMRUDDHI GOLD PALACE Pvt Ltd."

    # Default Employee Password for Showroom Sales Staff



def validate_security_configuration(s: Settings) -> None:
    """
    Validate that critical security environment variables exist and are properly configured.
    Never outputs or leaks the raw values.
    """
    errors = []
    if not s.ADMIN_EMAIL or not s.ADMIN_EMAIL.strip():
        errors.append("ADMIN_EMAIL is missing or empty in .env.")
    if not s.ADMIN_PASSWORD_HASH or not s.ADMIN_PASSWORD_HASH.strip():
        errors.append("ADMIN_PASSWORD_HASH is missing or empty in .env.")
    if not s.JWT_SECRET_KEY or len(s.JWT_SECRET_KEY.strip()) < 16:
        errors.append("JWT_SECRET_KEY is missing or too short in .env.")

    if errors:
        sys.stderr.write("\n=======================================================\n")
        sys.stderr.write(" [FATAL CONFIGURATION ERROR] Security Startup Failed:\n")
        for err in errors:
            sys.stderr.write(f"  - {err}\n")
        sys.stderr.write("=======================================================\n\n")
        raise RuntimeError("Security configuration validation failed. Check server-side .env.")


settings = Settings()
validate_security_configuration(settings)
