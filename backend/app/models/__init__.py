from backend.app.core.database import Base
from backend.app.models.branch import Branch, User, Admin
from backend.app.models.employee import Employee
from backend.app.models.activity import (
    CustomerActivity,
    Customer,
    SchemeRecord,
    EmployeeFormMedia,
    GoogleReview,
    AttireRecord,
    EmployeeCallLog,
)
from backend.app.models.outdoor_marketing import (
    OutdoorMarketingArea,
    OutdoorMarketingCustomer,
    OutdoorMarketingScheme,
    OutdoorMarketingActivity,
)
from backend.app.models.audit import AuditLog
from backend.app.models.attendance import EmployeeAttendance
from backend.app.models.feedback import CustomerFeedback
from backend.app.models.feedback_form import CustomerFeedbackFormLink, CustomerFeedbackFormResponse
from backend.app.models.telecaller import TelecallerCallRecord
from backend.app.models.whatsapp import WhatsAppTemplate, WhatsAppMessageLog
from backend.app.models.hr import EmployeePaySlip, EmployeeLeaveRequest
from backend.app.models.product import StockProduct

__all__ = [
    "Base",
    "Branch",
    "User",
    "Admin",
    "Employee",
    "CustomerActivity",
    "Customer",
    "SchemeRecord",
    "EmployeeFormMedia",
    "GoogleReview",
    "AttireRecord",
    "EmployeeCallLog",
    "OutdoorMarketingArea",
    "OutdoorMarketingCustomer",
    "OutdoorMarketingScheme",
    "OutdoorMarketingActivity",
    "AuditLog",
    "EmployeeAttendance",
    "CustomerFeedback",
    "CustomerFeedbackFormLink",
    "CustomerFeedbackFormResponse",
    "TelecallerCallRecord",
    "WhatsAppTemplate",
    "WhatsAppMessageLog",
    "EmployeePaySlip",
    "EmployeeLeaveRequest",
    "StockProduct",
]

