from backend.app.core.database import Base
from backend.app.models.shared.branch import Branch, User, Admin
from backend.app.models.shared.employee import Employee
from backend.app.models.shared.activity import (
    CustomerActivity,
    Customer,
    SchemeRecord,
    EmployeeFormMedia,
    GoogleReview,
    AttireRecord,
    EmployeeCallLog,
)
from backend.app.models.manager_dashboard.outdoor_marketing import (
    OutdoorMarketingArea,
    OutdoorMarketingCustomer,
    OutdoorMarketingScheme,
    OutdoorMarketingActivity,
)
from backend.app.models.admin_dashboard.audit import AuditLog
from backend.app.models.manager_dashboard.attendance import EmployeeAttendance
from backend.app.models.shared.feedback import CustomerFeedback
from backend.app.models.shared.feedback_form import CustomerFeedbackFormLink, CustomerFeedbackFormResponse
from backend.app.models.telecaller_dashboard.telecaller import TelecallerCallRecord
from backend.app.models.shared.whatsapp import WhatsAppTemplate, WhatsAppMessageLog
from backend.app.models.hr_dashboard.hr import EmployeePaySlip, EmployeeLeaveRequest
from backend.app.models.shared.product import StockProduct
from backend.app.models.shared.help_ticket import EmployeeHelpRequest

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
    "EmployeeHelpRequest",
]

