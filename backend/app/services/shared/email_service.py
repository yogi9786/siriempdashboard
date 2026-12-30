import logging
from typing import Optional
import httpx

from backend.app.core.config import settings

logger = logging.getLogger("email_service")

BREVO_SMTP_URL = "https://api.brevo.com/v3/smtp/email"


def _send_brevo_email(to_email: str, to_name: str, subject: str, html_content: str) -> tuple[bool, Optional[str]]:
    """Send a transactional email via Brevo API v3."""
    api_key = (settings.BREVO_API_KEY or "").strip()
    if not api_key:
        return False, "Brevo API key is not configured in .env (BREVO_API_KEY)."

    payload = {
        "sender": {
            "name": settings.BREVO_SENDER_NAME or "Siri Samruddhi Gold Palace",
            "email": settings.BREVO_SENDER_EMAIL or "noreply@ssgpdashboard.in",
        },
        "to": [{"email": to_email, "name": to_name or to_email}],
        "subject": subject,
        "htmlContent": html_content,
    }
    headers = {
        "api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(BREVO_SMTP_URL, json=payload, headers=headers)
        if 200 <= resp.status_code < 300:
            return True, None
        logger.error(f"Brevo API error ({resp.status_code}): {resp.text}")
        return False, f"Email service rejected request ({resp.status_code})."
    except Exception as exc:
        logger.error(f"Brevo email send failed: {exc}")
        return False, "Unable to reach Brevo email service."


def send_verification_email(to_email: str, full_name: str, verify_url: str) -> tuple[bool, Optional[str]]:
    """Send an email verification link via Brevo."""
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e0d5;border-radius:12px;background:#faf8f3;">
      <h2 style="color:#1d1d1b;margin-top:0;">Verify Your Email Address</h2>
      <p style="color:#4b473f;font-size:14px;">Hello <strong>{full_name}</strong>,</p>
      <p style="color:#4b473f;font-size:14px;">Please click the button below to verify your email address for your Siri Samruddhi Gold Palace dashboard account:</p>
      <p style="margin:24px 0;">
        <a href="{verify_url}" style="background:#1d1d1b;color:#f5c563;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block;">Verify Email</a>
      </p>
      <p style="color:#7c776e;font-size:12px;">Or copy this link:<br/>{verify_url}</p>
      <p style="color:#7c776e;font-size:12px;">This link expires in 24 hours.</p>
    </div>
    """
    return _send_brevo_email(to_email, full_name, "Verify Your Email - Siri Samruddhi Dashboard", html)


def send_password_reset_email(to_email: str, full_name: str, reset_url: str) -> tuple[bool, Optional[str]]:
    """Send a password reset link via Brevo."""
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e0d5;border-radius:12px;background:#faf8f3;">
      <h2 style="color:#1d1d1b;margin-top:0;">Reset Your Password</h2>
      <p style="color:#4b473f;font-size:14px;">Hello <strong>{full_name}</strong>,</p>
      <p style="color:#4b473f;font-size:14px;">We received a request to reset your Siri Samruddhi Gold Palace dashboard password. Click the button below to set a new password:</p>
      <p style="margin:24px 0;">
        <a href="{reset_url}" style="background:#1d1d1b;color:#f5c563;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block;">Reset Password</a>
      </p>
      <p style="color:#7c776e;font-size:12px;">Or copy this link:<br/>{reset_url}</p>
      <p style="color:#7c776e;font-size:12px;">This link expires in 30 minutes. If you did not request this, you can safely ignore this email.</p>
    </div>
    """
    return _send_brevo_email(to_email, full_name, "Password Reset - Siri Samruddhi Dashboard", html)
