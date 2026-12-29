import logging
from typing import List, Optional
from datetime import datetime, date, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from backend.app.core.config import settings
from backend.app.core.database import get_db, commit_or_rollback
from backend.app.models.shared.branch import User
from backend.app.models.shared.whatsapp import WhatsAppTemplate, WhatsAppMessageLog
from backend.app.schemas.shared.whatsapp import (
    WhatsAppTemplateCreate,
    WhatsAppTemplateUpdate,
    WhatsAppTemplateResponse,
    SendBulkWhatsAppRequest,
    SendBulkWhatsAppResponse,
    WhatsAppMessageLogResponse,
    WhatsAppStatsResponse,
)
from backend.app.services.shared.aisensy_service import AiSensyService
from backend.app.dependencies.auth import (
    get_current_manager,
    get_current_manager_or_admin,
    SuperAdminIdentity,
)

logger = logging.getLogger('whatsapp_helpers')

def _get_default_templates():
    return [
        {
            "name": "Special Purchase Thank You",
            "campaign_name": (settings.AISENSY_CAMPAIGN_SOLD or "sold-camp").strip(),
            "template_id": (settings.AISENSY_TEMPLATE_SOLD or "customer_purchase_thank_you").strip(),
            "category": "Sold",
            "description": "Hearty congratulations on your precious purchase from Siri Samruddhi Gold Palace! We look forward to adorning your special moments.",
            "media_url": settings.AISENSY_MEDIA_URL_SOLD,
        },
        {
            "name": "Gold Exchange Privilege",
            "campaign_name": (settings.AISENSY_CAMPAIGN_EXCHANGE or "Exchangejwellery").strip(),
            "template_id": (settings.AISENSY_TEMPLATE_EXCHANGE or "jewellery_exchange_thank_you").strip(),
            "category": "Exchange",
            "description": "Thank you for visiting Siri Samruddhi Gold Palace. Bring your old gold and upgrade to 100% BIS Hallmarked 916 HUID bridal and daily-wear collections.",
            "media_url": settings.AISENSY_MEDIA_URL_EXCHANGE,
        },
        {
            "name": "Reserved Jewellery In-Hold Follow-up",
            "campaign_name": (settings.AISENSY_CAMPAIGN_IN_HOLD or "Holdcamp").strip(),
            "template_id": (settings.AISENSY_TEMPLATE_IN_HOLD or "jewellery_hold_reminder").strip(),
            "category": "Follow-up",
            "description": "Greetings from Siri Samruddhi Gold Palace. Your selected jewellery design is reserved for you. Visit our showroom or reply to finalize your purchase.",
            "media_url": settings.AISENSY_MEDIA_URL_IN_HOLD,
        },
        {
            "name": "Showroom Visit Thank You",
            "campaign_name": (settings.AISENSY_CAMPAIGN_WALKIN or "Thankyouforvisiting").strip(),
            "template_id": (settings.AISENSY_TEMPLATE_WALKIN or "thank_you_for_visiting").strip(),
            "category": "General",
            "description": "Thank you for visiting Siri Samruddhi Gold Palace! We look forward to serving you again with our exclusive BIS Hallmarked collections.",
            "media_url": settings.AISENSY_MEDIA_URL_WALKIN,
        },
        {
            "name": "Diwali Festival Special Offer",
            "campaign_name": "diwali_festival_special",
            "template_id": "festival_offer_v1",
            "category": "Festival & Offers",
            "description": "Celebrate this festive season with Siri Samruddhi Gold Palace! Enjoy zero making charges on select gold jewellery & exclusive silver gift sets.",
            "media_url": settings.AISENSY_DEFAULT_MEDIA_URL,
        },
        {
            "name": "New Bridal & Antique Collection Arrival",
            "campaign_name": "new_bridal_collection_arrival",
            "template_id": "new_collection_v1",
            "category": "Offers",
            "description": "Explore our newly arrived handcrafted antique gold & diamond bridal collections at Siri Samruddhi Gold Palace. Special showroom prices valid this week!",
            "media_url": settings.AISENSY_DEFAULT_MEDIA_URL,
        },
    ]


def _seed_default_templates_if_empty(db: Session):
    """Seeds showroom standard templates if table has no records, and repairs legacy campaign names."""
    defaults = _get_default_templates()
    count = db.query(WhatsAppTemplate).count()
    if count == 0:
        for tpl_data in defaults:
            tpl = WhatsAppTemplate(**tpl_data, is_active=True)
            db.add(tpl)
        try:
            db.commit()
            logger.info("Successfully seeded default showroom WhatsApp templates.")
        except Exception as e:
            db.rollback()
            logger.warning(f"Error seeding default templates: {e}")
        return

    # Sync legacy placeholder campaign names & missing media URLs on existing default rows
    legacy_map = {
        "customer_exchange_thank_you": (
            (settings.AISENSY_CAMPAIGN_EXCHANGE or "Exchangejwellery").strip(),
            (settings.AISENSY_TEMPLATE_EXCHANGE or "jewellery_exchange_thank_you").strip(),
            settings.AISENSY_MEDIA_URL_EXCHANGE,
        ),
        "customer_in_hold_update": (
            (settings.AISENSY_CAMPAIGN_IN_HOLD or "Holdcamp").strip(),
            (settings.AISENSY_TEMPLATE_IN_HOLD or "jewellery_hold_reminder").strip(),
            settings.AISENSY_MEDIA_URL_IN_HOLD,
        ),
        "sold-camp": (
            (settings.AISENSY_CAMPAIGN_SOLD or "sold-camp").strip(),
            (settings.AISENSY_TEMPLATE_SOLD or "customer_purchase_thank_you").strip(),
            settings.AISENSY_MEDIA_URL_SOLD,
        ),
    }
    changed = False
    for old_camp, (new_camp, new_tpl_id, new_media) in legacy_map.items():
        row = db.query(WhatsAppTemplate).filter(WhatsAppTemplate.campaign_name == old_camp).first()
        if row:
            if row.campaign_name != new_camp:
                row.campaign_name = new_camp
                row.template_id = new_tpl_id
                changed = True
            if not row.media_url and new_media:
                row.media_url = new_media
                changed = True

    walkin_camp = (settings.AISENSY_CAMPAIGN_WALKIN or "Thankyouforvisiting").strip()
    if not db.query(WhatsAppTemplate).filter(WhatsAppTemplate.campaign_name == walkin_camp).first():
        walkin_tpl = next((d for d in defaults if d["campaign_name"] == walkin_camp), None)
        if walkin_tpl:
            db.add(WhatsAppTemplate(**walkin_tpl, is_active=True))
            changed = True

    if changed:
        try:
            db.commit()
        except Exception as e:
            db.rollback()
            logger.warning(f"Error syncing default WhatsApp templates: {e}")


def _resolve_campaign_delivery_config(campaign_name: str, explicit_media_url: Optional[str]):
    """Resolves per-campaign AiSensy API key and fallback media URL for known campaigns."""
    camp_lower = campaign_name.strip().lower()
    master_key = (getattr(settings, "AISENSY_API_KEY", "") or "").strip()

    campaign_map = {
        (getattr(settings, "AISENSY_CAMPAIGN_SOLD", "") or "sold-camp").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_SOLD", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_SOLD", None),
        ),
        (getattr(settings, "AISENSY_CAMPAIGN_EXCHANGE", "") or "Exchangejwellery").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_EXCHANGE", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_EXCHANGE", None),
        ),
        (getattr(settings, "AISENSY_CAMPAIGN_IN_HOLD", "") or "Holdcamp").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_IN_HOLD", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_IN_HOLD", None),
        ),
        (getattr(settings, "AISENSY_CAMPAIGN_WALKIN", "") or "Thankyouforvisiting").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_WALKIN", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_WALKIN", None),
        ),
        (getattr(settings, "AISENSY_CAMPAIGN_LOST", "") or "Thankyouforvisiting").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_LOST", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_LOST", None),
        ),
        (getattr(settings, "AISENSY_CAMPAIGN_OUTDOOR", "") or "outdoor-camp").strip().lower(): (
            getattr(settings, "AISENSY_API_KEY_OUTDOOR", None) or master_key,
            getattr(settings, "AISENSY_MEDIA_URL_OUTDOOR", None),
        ),
    }

    resolved_key, fallback_media = campaign_map.get(camp_lower, (master_key, None))
    resolved_media = explicit_media_url or (fallback_media.strip() if isinstance(fallback_media, str) and fallback_media.strip() else None)
    return (resolved_key or master_key).strip(), resolved_media


