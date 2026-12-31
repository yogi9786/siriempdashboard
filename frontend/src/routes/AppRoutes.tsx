import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';
import { AdminProtectedRoute } from './AdminProtectedRoute';
import { DashboardLayout } from '../components/manager-dashboard/layout/DashboardLayout';
import { AdminLayout } from '../components/admin-dashboard/layout/AdminLayout';
import { LoadingSpinner } from '../components/shared/ui/LoadingSpinner';

// Auth Pages
const LoginPage = lazy(() => import('../pages/shared/auth/LoginPage').then(m => ({ default: m.LoginPage })));
const VerifyEmailPage = lazy(() => import('../pages/shared/auth/VerifyEmailPage').then(m => ({ default: m.VerifyEmailPage })));
const ResetPasswordPage = lazy(() => import('../pages/shared/auth/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })));
const AdminLoginPage = lazy(() => import('../pages/admin-dashboard/auth/AdminLoginPage').then(m => ({ default: m.AdminLoginPage })));

// Manager Module Pages
const DashboardPage = lazy(() => import('../pages/manager-dashboard/dashboard/DashboardPage').then(m => ({ default: m.DashboardPage })));
const EmployeeListPage = lazy(() => import('../pages/manager-dashboard/employees/EmployeeListPage').then(m => ({ default: m.EmployeeListPage })));
const EmployeeAddPage = lazy(() => import('../pages/manager-dashboard/employees/EmployeeAddPage').then(m => ({ default: m.EmployeeAddPage })));
const EmployeeDetailPage = lazy(() => import('../pages/manager-dashboard/employees/EmployeeDetailPage').then(m => ({ default: m.EmployeeDetailPage })));
const CustomerActivityPage = lazy(() => import('../pages/manager-dashboard/customers/CustomerActivityPage').then(m => ({ default: m.CustomerActivityPage })));
const GalleryPage = lazy(() => import('../pages/manager-dashboard/gallery/GalleryPage').then(m => ({ default: m.GalleryPage })));
const GoogleReviewsPage = lazy(() => import('../pages/manager-dashboard/reviews/GoogleReviewsPage').then(m => ({ default: m.GoogleReviewsPage })));
const AttirePage = lazy(() => import('../pages/manager-dashboard/attire/AttirePage').then(m => ({ default: m.AttirePage })));
const OutdoorMarketingPage = lazy(() => import('../pages/manager-dashboard/outdoor/OutdoorMarketingPage').then(m => ({ default: m.OutdoorMarketingPage })));
const OutdoorDatabasePage = lazy(() => import('../pages/manager-dashboard/outdoor/OutdoorDatabasePage').then(m => ({ default: m.OutdoorDatabasePage })));
const AccountSettingsPage = lazy(() => import('../pages/manager-dashboard/account/AccountSettingsPage').then(m => ({ default: m.AccountSettingsPage })));
const ShowroomCustomerLogPage = lazy(() => import('../pages/manager-dashboard/customers/ShowroomCustomerLogPage').then(m => ({ default: m.ShowroomCustomerLogPage })));
const OutdoorCustomerLeadsPage = lazy(() => import('../pages/manager-dashboard/outdoor/OutdoorCustomerLeadsPage').then(m => ({ default: m.OutdoorCustomerLeadsPage })));
const PendingCustomerActivityPage = lazy(() => import('../pages/manager-dashboard/customers/PendingCustomerActivityPage').then(m => ({ default: m.PendingCustomerActivityPage })));
const ManagerReportsPage = lazy(() => import('../pages/manager-dashboard/customers/ManagerReportsPage').then(m => ({ default: m.ManagerReportsPage })));
const ManagerLeavesPage = lazy(() => import('../pages/manager-dashboard/leaves/ManagerLeavesPage').then(m => ({ default: m.ManagerLeavesPage })));
const WhatsAppTemplatesPage = lazy(() => import('../pages/manager-dashboard/whatsapp/WhatsAppTemplatesPage').then(m => ({ default: m.WhatsAppTemplatesPage })));

// HR Management Portal Pages & Guard
import { HrProtectedRoute } from './HrProtectedRoute';
import { HrLayout } from '../components/hr-dashboard/layout/HrLayout';
const HrDashboardPage = lazy(() => import('../pages/hr-dashboard/HrDashboardPage').then(m => ({ default: m.HrDashboardPage })));
const HrEmployeesPage = lazy(() => import('../pages/hr-dashboard/HrEmployeesPage').then(m => ({ default: m.HrEmployeesPage })));
const HrPaySlipsPage = lazy(() => import('../pages/hr-dashboard/HrPaySlipsPage').then(m => ({ default: m.HrPaySlipsPage })));
const HrCustomersPage = lazy(() => import('../pages/hr-dashboard/HrCustomersPage').then(m => ({ default: m.HrCustomersPage })));
const HrLeavesPage = lazy(() => import('../pages/hr-dashboard/HrLeavesPage').then(m => ({ default: m.HrLeavesPage })));
const HrSalesReportPage = lazy(() => import('../pages/hr-dashboard/HrSalesReportPage').then(m => ({ default: m.HrSalesReportPage })));
const HrSchemesReportPage = lazy(() => import('../pages/hr-dashboard/HrSchemesReportPage').then(m => ({ default: m.HrSchemesReportPage })));
const HrHelpRequestsPage = lazy(() => import('../pages/hr-dashboard/HrHelpRequestsPage').then(m => ({ default: m.HrHelpRequestsPage })));
const HrProfilePage = lazy(() => import('../pages/hr-dashboard/HrProfilePage').then(m => ({ default: m.HrProfilePage })));
const SchemeManagementPage = lazy(() => import('../components/shared/schemes/SchemeManagementPage').then(m => ({ default: m.SchemeManagementPage })));

// Employee Module Pages & Guard
import { EmployeeProtectedRoute } from './EmployeeProtectedRoute';
const EmployeePortalPage = lazy(() => import('../pages/employee-dashboard/EmployeePortalPage').then(m => ({ default: m.EmployeePortalPage })));
const EmployeeProfilePage = lazy(() => import('../pages/employee-dashboard/EmployeeProfilePage').then(m => ({ default: m.EmployeeProfilePage })));

// Super Admin Enterprise Module Pages
const AdminDashboardPage = lazy(() => import('../pages/admin-dashboard/dashboard/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const AdminBranchListPage = lazy(() => import('../pages/admin-dashboard/branches/AdminBranchListPage').then(m => ({ default: m.AdminBranchListPage })));
const AdminBranchDetailPage = lazy(() => import('../pages/admin-dashboard/branches/AdminBranchDetailPage').then(m => ({ default: m.AdminBranchDetailPage })));
const AdminManagerPage = lazy(() => import('../pages/admin-dashboard/managers/AdminManagerPage').then(m => ({ default: m.AdminManagerPage })));
const AdminEmployeeListPage = lazy(() => import('../pages/admin-dashboard/employees/AdminEmployeeListPage').then(m => ({ default: m.AdminEmployeeListPage })));
const AdminEmployeeDetailPage = lazy(() => import('../pages/admin-dashboard/employees/AdminEmployeeDetailPage').then(m => ({ default: m.AdminEmployeeDetailPage })));
const AdminLeavesPage = lazy(() => import('../pages/admin-dashboard/leaves/AdminLeavesPage').then(m => ({ default: m.AdminLeavesPage })));
const AdminPerformancePage = lazy(() => import('../pages/admin-dashboard/performance/AdminPerformancePage').then(m => ({ default: m.AdminPerformancePage })));
const AdminCustomerPage = lazy(() => import('../pages/admin-dashboard/customers/AdminCustomerPage').then(m => ({ default: m.AdminCustomerPage })));
const AdminRevenuePage = lazy(() => import('../pages/admin-dashboard/revenue/AdminRevenuePage').then(m => ({ default: m.AdminRevenuePage })));
const AdminCustomerActivitiesPage = lazy(() => import('../pages/admin-dashboard/customers/AdminCustomerActivitiesPage').then(m => ({ default: m.AdminCustomerActivitiesPage })));
const AdminGoldSchemesPage = lazy(() => import('../pages/admin-dashboard/schemes/AdminGoldSchemesPage').then(m => ({ default: m.AdminGoldSchemesPage })));
const AdminOutdoorMarketingPage = lazy(() => import('../pages/admin-dashboard/outdoor/AdminOutdoorMarketingPage').then(m => ({ default: m.AdminOutdoorMarketingPage })));
const AdminGoogleReviewsPage = lazy(() => import('../pages/admin-dashboard/reviews/AdminGoogleReviewsPage').then(m => ({ default: m.AdminGoogleReviewsPage })));
const AdminAttirePage = lazy(() => import('../pages/admin-dashboard/attire/AdminAttirePage').then(m => ({ default: m.AdminAttirePage })));
const AdminGalleryPage = lazy(() => import('../pages/admin-dashboard/gallery/AdminGalleryPage').then(m => ({ default: m.AdminGalleryPage })));
const AdminAuditLogsPage = lazy(() => import('../pages/admin-dashboard/audit/AdminAuditLogsPage').then(m => ({ default: m.AdminAuditLogsPage })));
const AdminReportsPage = lazy(() => import('../pages/admin-dashboard/customers/AdminReportsPage').then(m => ({ default: m.AdminReportsPage })));
const CustomerFeedbackFormPage = lazy(() => import('../pages/shared/feedback/CustomerFeedbackFormPage').then(m => ({ default: m.CustomerFeedbackFormPage })));
const FeedbackFormResponsesPage = lazy(() => import('../pages/shared/feedback/FeedbackFormResponsesPage').then(m => ({ default: m.FeedbackFormResponsesPage })));
import { TelecallerProtectedRoute } from './TelecallerProtectedRoute';
import { TelecallerLayout } from '../components/telecaller-dashboard/layout/TelecallerLayout';
const TelecallerLoginPage = lazy(() => import('../pages/telecaller-dashboard/TelecallerLoginPage').then(m => ({ default: m.TelecallerLoginPage })));
const TelecallerDashboardPage = lazy(() => import('../pages/telecaller-dashboard/TelecallerDashboardPage').then(m => ({ default: m.TelecallerDashboardPage })));
const TelecallerCallActivitiesPage = lazy(() => import('../pages/telecaller-dashboard/TelecallerCallActivitiesPage').then(m => ({ default: m.TelecallerCallActivitiesPage })));
const TelecallerCallsListPage = lazy(() => import('../pages/telecaller-dashboard/TelecallerCallsListPage').then(m => ({ default: m.TelecallerCallsListPage })));
import { DeveloperProtectedRoute } from './DeveloperProtectedRoute';
const DeveloperLoginPage = lazy(() => import('../pages/developer-dashboard/DeveloperLoginPage').then(m => ({ default: m.DeveloperLoginPage })));
const DeveloperPortalPage = lazy(() => import('../pages/developer-dashboard/DeveloperPortalPage').then(m => ({ default: m.DeveloperPortalPage })));

const SuspenseLoader: React.FC = () => (
  <LoadingSpinner fullPage message="Loading..." />
);

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<SuspenseLoader />}>
      <Routes>
        {/* First Page / Authentication Routes */}
        <Route path="/" element={<LoginPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="/telecaller/login" element={<TelecallerLoginPage />} />
        <Route path="/developer/login" element={<DeveloperLoginPage />} />
        <Route path="/feedback/:token" element={<CustomerFeedbackFormPage />} />

        {/* Protected Employee Portal Routes (Strictly Customer Logs & Call Logs) */}
        <Route element={<EmployeeProtectedRoute />}>
          <Route path="/employee" element={<Navigate to="/employee/activity" replace />} />
          <Route path="/employee/activity" element={<EmployeePortalPage />} />
          <Route path="/employee/profile" element={<EmployeeProfilePage />} />
        </Route>

        {/* Protected Showroom Manager Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/customer-logs" element={<ShowroomCustomerLogPage />} />
            <Route path="/reports" element={<ManagerReportsPage />} />
            <Route path="/pending-customer-activity" element={<PendingCustomerActivityPage />} />
            <Route path="/leave-requests" element={<ManagerLeavesPage />} />
            <Route path="/scheme-management" element={<SchemeManagementPage portalRole="MANAGER" />} />
            <Route path="/customers" element={<CustomerActivityPage />} />
            <Route path="/customer-activity" element={<Navigate to="/customer-logs" replace />} />
            <Route path="/whatsapp" element={<Navigate to="/dashboard" replace />} />
            <Route path="/whatsapp-templates" element={<Navigate to="/dashboard" replace />} />
            <Route path="/employees" element={<EmployeeListPage />} />
            <Route path="/employees/add" element={<EmployeeAddPage />} />
            <Route path="/employees/:id" element={<EmployeeDetailPage />} />
            <Route path="/attendance" element={<Navigate to="/dashboard" replace />} />
            <Route path="/gallery" element={<Navigate to="/dashboard" replace />} />
            <Route path="/google-reviews" element={<GoogleReviewsPage />} />
            <Route path="/feedback-responses" element={<FeedbackFormResponsesPage />} />
            <Route path="/outdoor-marketing" element={<OutdoorMarketingPage />} />
            <Route path="/outdoor-database" element={<OutdoorDatabasePage />} />
            <Route path="/outdoor-marketing/daily" element={<OutdoorMarketingPage />} />
            <Route path="/outdoor-customers" element={<Navigate to="/outdoor-marketing" replace />} />
            <Route path="/outdoor" element={<Navigate to="/outdoor-marketing" replace />} />
            <Route path="/revenue" element={<Navigate to="/dashboard" replace />} />
            <Route path="/account" element={<AccountSettingsPage />} />

            <Route path="/profile" element={<Navigate to="/account" replace />} />
          </Route>
        </Route>

        {/* Protected HR Management Portal Routes */}
        <Route element={<HrProtectedRoute />}>
          <Route element={<HrLayout />}>
            <Route path="/hr" element={<Navigate to="/hr/dashboard" replace />} />
            <Route path="/hr/dashboard" element={<HrDashboardPage />} />
            <Route path="/hr/employees" element={<HrEmployeesPage />} />
            <Route path="/hr/employees/add" element={<HrEmployeesPage />} />
            <Route path="/hr/payslips" element={<HrPaySlipsPage />} />
            <Route path="/hr/customers" element={<HrCustomersPage />} />
            <Route path="/hr/revenue" element={<Navigate to="/hr/dashboard" replace />} />
            <Route path="/hr/review-points" element={<GoogleReviewsPage />} />
            <Route path="/hr/leaves" element={<HrLeavesPage />} />
            <Route path="/hr/sales-report" element={<HrSalesReportPage />} />
            <Route path="/hr/schemes-report" element={<HrSchemesReportPage />} />
            <Route path="/hr/scheme-management" element={<SchemeManagementPage portalRole="HR" />} />
            <Route path="/hr/help-requests" element={<HrHelpRequestsPage />} />
            <Route path="/hr/profile" element={<HrProfilePage />} />
          </Route>
        </Route>

        {/* Protected Super Admin Enterprise Routes */}
        <Route element={<AdminProtectedRoute />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="/admin/branches" element={<AdminBranchListPage />} />
            <Route path="/admin/branches/:id" element={<AdminBranchDetailPage />} />
            <Route path="/admin/managers" element={<AdminManagerPage />} />
            <Route path="/admin/employees" element={<AdminEmployeeListPage />} />
            <Route path="/admin/employees/:id" element={<AdminEmployeeDetailPage />} />
            <Route path="/admin/leaves" element={<AdminLeavesPage />} />
            <Route path="/admin/attendance" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/performance" element={<AdminPerformancePage />} />
            <Route path="/admin/customers" element={<AdminCustomerPage />} />
            <Route path="/admin/revenue" element={<AdminRevenuePage />} />
            <Route path="/admin/customer-activities" element={<AdminCustomerActivitiesPage />} />
            <Route path="/admin/customer-logs" element={<ShowroomCustomerLogPage />} />
            <Route path="/admin/gold-schemes" element={<AdminGoldSchemesPage />} />
            <Route path="/admin/scheme-management" element={<SchemeManagementPage portalRole="ADMIN" />} />
            <Route path="/admin/outdoor-marketing" element={<AdminOutdoorMarketingPage />} />
            <Route path="/admin/outdoor-customers" element={<OutdoorCustomerLeadsPage />} />
            <Route path="/admin/google-reviews" element={<AdminGoogleReviewsPage />} />
            <Route path="/admin/feedback-responses" element={<FeedbackFormResponsesPage />} />
            <Route path="/admin/attire" element={<AdminAttirePage />} />
            <Route path="/admin/gallery" element={<AdminGalleryPage />} />
            <Route path="/admin/reports" element={<AdminReportsPage />} />
            <Route path="/admin/whatsapp" element={<WhatsAppTemplatesPage />} />
            <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
            <Route path="/admin/settings" element={<Navigate to="/admin/dashboard" replace />} />
          </Route>
        </Route>

        {/* Protected Telecaller Follow-Up Portal Routes */}
        <Route element={<TelecallerProtectedRoute />}>
          <Route element={<TelecallerLayout />}>
            <Route path="/telecaller" element={<Navigate to="/telecaller/dashboard" replace />} />
            <Route path="/telecaller/dashboard" element={<TelecallerDashboardPage />} />
            <Route path="/telecaller/call-activities" element={<TelecallerCallActivitiesPage />} />
            <Route path="/telecaller/attended-calls" element={<TelecallerCallsListPage mode="ATTENDED" />} />
            <Route path="/telecaller/pending-calls" element={<TelecallerCallsListPage mode="PENDING" />} />
            <Route path="/telecaller/feedback-responses" element={<FeedbackFormResponsesPage />} />
          </Route>
        </Route>

        {/* Protected Developer Stock & Billing Portal Routes */}
        <Route element={<DeveloperProtectedRoute />}>
          <Route path="/developer" element={<Navigate to="/developer/stock" replace />} />
          <Route path="/developer/stock" element={<DeveloperPortalPage />} />
        </Route>

        {/* 404 Catch-All */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
};
