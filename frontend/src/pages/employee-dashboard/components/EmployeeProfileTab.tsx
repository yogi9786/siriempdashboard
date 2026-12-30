import React, { useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Edit2,
  HelpCircle,
  IdCard,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Send,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { getMediaUrl } from '../../../utils/media';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

export interface EmployeePerformanceData {
  employee: {
    id: number;
    employee_code: string;
    full_name: string;
    designation: string;
    department: string;
    phone: string;
    email: string;
    email_verified?: boolean;
    has_custom_password?: boolean;
    date_of_joining: string | null;
    branch_name: string;
    branch_code: string;
    profile_photo_url?: string | null;
  };
}

interface EmployeeProfileTabProps {
  performance: EmployeePerformanceData | null;
  isLoading: boolean;
  onRefresh: () => void;
}

const formatDate = (dateStr?: string | null): string => {
  if (!dateStr) return 'Not recorded';
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
};

export const EmployeeProfileTab: React.FC<EmployeeProfileTabProps> = ({
  performance,
  isLoading,
  onRefresh,
}) => {
  const { success, error: toastError } = useToast();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSendingVerify, setIsSendingVerify] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [helpName, setHelpName] = useState('');
  const [helpCode, setHelpCode] = useState('');
  const [helpSubject, setHelpSubject] = useState('');
  const [helpMessage, setHelpMessage] = useState('');
  const [isSendingHelp, setIsSendingHelp] = useState(false);
  const [myHelpTickets, setMyHelpTickets] = useState<any[]>([]);

  const emp = performance?.employee;
  const nameChangeStorageKey = `emp_name_changed_${emp?.id || 'self'}`;
  const hasChangedNameOnce = (() => {
    try {
      return localStorage.getItem(nameChangeStorageKey) === '1';
    } catch {
      return false;
    }
  })();

  const openEditProfile = () => {
    setEditName(emp?.full_name || '');
    setEditPhone(emp?.phone || '');
    setEditEmail(emp?.email || '');
    setIsEditingEmail(false);
    setIsEditOpen(true);
    onRefresh();
  };

  const openHelpModal = async () => {
    setHelpName(emp?.full_name || '');
    setHelpCode(emp?.employee_code || '');
    setHelpSubject('');
    setHelpMessage('');
    setIsHelpOpen(true);
    try {
      const res = await api.get('/api/v1/employee/help-requests');
      setMyHelpTickets(Array.isArray(res.data) ? res.data : []);
    } catch {}
  };

  const handleSubmitHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!helpSubject.trim() || !helpMessage.trim()) {
      toastError('Please enter both subject and message.');
      return;
    }
    try {
      setIsSendingHelp(true);
      await api.post('/api/v1/employee/help-requests', {
        employee_name: helpName.trim() || emp?.full_name,
        employee_code: helpCode.trim() || emp?.employee_code,
        target_portal: 'BOTH',
        subject: helpSubject.trim(),
        message: helpMessage.trim(),
      });
      success('Help request sent to HR & Developer Help Center.');
      setHelpSubject('');
      setHelpMessage('');
      const res = await api.get('/api/v1/employee/help-requests');
      setMyHelpTickets(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to send help request.');
    } finally {
      setIsSendingHelp(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      toastError('Full name is required.');
      return;
    }
    try {
      setIsSavingProfile(true);
      const nameChanged = editName.trim() !== (emp?.full_name || '').trim();
      await api.put('/api/v1/employee/profile', {
        full_name: hasChangedNameOnce ? undefined : editName.trim(),
        phone: editPhone.trim(),
      });
      if (nameChanged && !hasChangedNameOnce) {
        try {
          localStorage.setItem(nameChangeStorageKey, '1');
        } catch {}
      }
      const trimmedEmail = editEmail.trim().toLowerCase();
      const currentEmail = (emp?.email || '').trim().toLowerCase();
      if (trimmedEmail && trimmedEmail !== currentEmail) {
        const emailRes = await api.put('/api/v1/auth/email', { email: trimmedEmail });
        success(emailRes.data?.message || 'Profile updated & verification email sent.');
      } else {
        success('Profile updated successfully.');
      }
      setIsEditOpen(false);
      onRefresh();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleVerifyEmailAction = async () => {
    const trimmedEmail = editEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      toastError('Please enter a valid email address first.');
      return;
    }
    try {
      setIsSendingVerify(true);
      const res = await api.put('/api/v1/auth/email', { email: trimmedEmail });
      success(res.data?.message || 'Verification email sent!');
      setIsEditingEmail(false);
      onRefresh();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to send verification email.');
    } finally {
      setIsSendingVerify(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!emp?.email || !emp?.email_verified) {
      toastError('Please add and verify your email first before resetting your password.');
      return;
    }
    try {
      setIsSendingReset(true);
      const res = await api.post('/api/v1/auth/request-password-reset', {});
      success(res.data?.message || 'Password reset link sent to your verified email.');
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to send password reset email.');
    } finally {
      setIsSendingReset(false);
    }
  };

  if (isLoading && !emp) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 rounded-full border-3 border-[#C6A45C] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold text-[#6B6559]">Loading your profile...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Help & Support Modal */}
      {isHelpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-[#E4DFD4] space-y-4 text-[#1D1D1B] max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-[#EFEBE1] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Employee Help &amp; Support</h3>
                  <p className="text-[11px] text-[#6B6559]">Send a message to HR &amp; Developer Help Center</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                className="p-1.5 rounded-lg text-[#8A8479] hover:text-[#1D1D1B] hover:bg-[#FAF8F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitHelp} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Name *</label>
                  <input
                    type="text"
                    value={helpName}
                    onChange={(e) => setHelpName(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Employee ID *</label>
                  <input
                    type="text"
                    value={helpCode}
                    onChange={(e) => setHelpCode(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-mono font-bold uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Subject *</label>
                <input
                  type="text"
                  value={helpSubject}
                  onChange={(e) => setHelpSubject(e.target.value)}
                  required
                  placeholder="Enter subject (e.g. Leave / Payslip / Login / Bug)"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Message *</label>
                <textarea
                  rows={3}
                  value={helpMessage}
                  onChange={(e) => setHelpMessage(e.target.value)}
                  required
                  placeholder="Describe your issue or request..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsHelpOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#6B6559] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSendingHelp}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#E5C378] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSendingHelp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{isSendingHelp ? 'Sending...' : 'Submit Help Request'}</span>
                </button>
              </div>
            </form>

            {myHelpTickets.length > 0 && (
              <div className="pt-3 border-t border-[#EFEBE1] space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8479]">Your Recent Help Requests</p>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {myHelpTickets.map((t) => (
                    <div key={t.id} className="p-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1D1D1B] truncate">{t.subject}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {t.status}
                        </span>
                      </div>
                      {t.admin_note && (
                        <p className="text-[11px] text-emerald-700">Reply: {t.admin_note}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit My Profile Modal */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-[#E4DFD4] space-y-4 text-[#1D1D1B]">
            <div className="flex items-center justify-between gap-2 border-b border-[#EFEBE1] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold">Edit My Profile</h3>
                  <p className="text-[11px] text-[#6B6559]">Update your details, verify email, or reset password</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditOpen(false)}
                className="p-1.5 rounded-lg text-[#8A8479] hover:text-[#1D1D1B] hover:bg-[#FAF8F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[#1D1D1B]">Full Name</label>
                  <span className="text-[10px] font-semibold text-[#8A8479]">
                    {hasChangedNameOnce ? 'Locked (already changed once)' : 'Editable once only'}
                  </span>
                </div>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={hasChangedNameOnce}
                  required
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#C6A45C] disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Enter phone number"
                  className="w-full px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-mono font-semibold focus:outline-none focus:border-[#C6A45C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[#1D1D1B]">Email Address</label>
                  {emp?.email && (
                    emp.email_verified ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" /> Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
                        <ShieldAlert className="w-3 h-3" /> Pending Verify
                      </span>
                    )
                  )}
                </div>
                {emp?.email && emp.email_verified && !isEditingEmail ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3]">
                    <span className="text-xs font-semibold text-[#1D1D1B] truncate">{emp.email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditEmail(emp.email || '');
                        setIsEditingEmail(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#D8D1C5] text-[#1D1D1B] text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Enter email & click Verify"
                      className="flex-1 px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-xs font-semibold focus:outline-none focus:border-[#C6A45C]"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyEmailAction}
                      disabled={isSendingVerify}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#E5C378] text-[11px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isSendingVerify ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                      <span>Verify Email</span>
                    </button>
                    {isEditingEmail && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditEmail(emp?.email || '');
                          setIsEditingEmail(false);
                        }}
                        className="p-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#6B6559] cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Login Password</label>
                {(!emp?.email || !emp?.email_verified) && (
                  <p className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>Please add and verify your email first before resetting your password.</span>
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3]">
                  <div className="min-w-0">
                    <span className="text-xs font-mono font-bold text-[#1D1D1B]">••••••••</span>
                    <span className="block text-[10px] text-[#7C776E]">
                      {emp?.has_custom_password ? 'Personal password set (encrypted)' : 'Default password (encrypted)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSendPasswordReset}
                    disabled={isSendingReset}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#D8D1C5] text-[#1D1D1B] text-[11px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {isSendingReset ? <Loader2 className="w-3 h-3 animate-spin" /> : <KeyRound className="w-3 h-3 text-[#B45309]" />}
                    <span>Reset Password</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-xs font-bold text-[#6B6559] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-[#E5C378] text-xs font-bold cursor-pointer"
                >
                  {isSavingProfile ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. Profile Hero Card */}
      <div className="relative overflow-hidden bg-black border border-[#27272A] rounded-2xl sm:rounded-3xl p-5 sm:p-8 text-white shadow-sm">
        <div className="pointer-events-none absolute -top-20 -right-14 w-64 h-64 rounded-full bg-[#C6A45C]/15 blur-3xl" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#27272A] border border-[#C6A45C]/60 flex items-center justify-center text-[#E5C378] font-black text-2xl sm:text-3xl shrink-0 overflow-hidden">
              {emp?.profile_photo_url ? (
                <img
                  src={getMediaUrl(emp.profile_photo_url)}
                  alt={emp.full_name}
                  className="w-full h-full object-cover"
                />
              ) : (
                (emp?.full_name || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">
                  {emp?.full_name || 'Staff Member'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[#C6A45C]/20 border border-[#C6A45C]/40 text-[#E5C378] text-[11px] font-mono font-bold">
                  {emp?.employee_code || 'STAFF'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#D4D4D8] font-medium">
                {emp?.designation || 'Sales Executive'} • {emp?.department || 'Sales Department'}
              </p>
              <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#E5C378]" />
                <span>{emp?.branch_name || 'Showroom'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={openHelpModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-extrabold transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#E5C378]" />
              <span>Help</span>
            </button>
            <button
              type="button"
              onClick={openEditProfile}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C6A45C] hover:bg-[#B89448] text-black text-xs font-extrabold transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors cursor-pointer"
              title="Refresh profile"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Wide, Clear Profile Details Grid */}
      <div className="bg-white border border-[#E4DFD4] rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-center justify-between border-b border-[#F0ECE3] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] flex items-center justify-center text-[#B45309]">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1D1D1B]">Personal &amp; Account Information</h3>
              <p className="text-xs text-[#6B6559]">Your showroom staff details, verified email, and login password</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#B45309]" />
              Full Name
            </span>
            <p className="text-sm font-bold text-[#1D1D1B]">{emp?.full_name || '—'}</p>
            <p className="text-[10px] text-[#7C776E]">
              {hasChangedNameOnce ? 'Name already updated once' : 'Can be changed once in Edit Profile'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
              <IdCard className="w-3.5 h-3.5 text-[#536B8A]" />
              Employee ID
            </span>
            <p className="text-sm font-mono font-bold text-[#1D1D1B]">{emp?.employee_code || '—'}</p>
            <p className="text-[10px] text-[#7C776E]">{emp?.designation || 'Sales Executive'}</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#21845F]" />
              Showroom &amp; Department
            </span>
            <p className="text-sm font-bold text-[#1D1D1B]">{emp?.branch_name || '—'}</p>
            <p className="text-[10px] text-[#7C776E]">{emp?.department || 'Sales Department'}</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#0284C7]" />
              Phone Number
            </span>
            <p className="text-sm font-mono font-bold text-[#1D1D1B]">{emp?.phone || 'Not added'}</p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#D97706]" />
              Date of Joining
            </span>
            <p className="text-sm font-bold text-[#1D1D1B]">{formatDate(emp?.date_of_joining)}</p>
          </div>

          <div
            className={`p-4 rounded-2xl border space-y-1.5 ${
              !emp?.email
                ? 'bg-amber-50/60 border-amber-300'
                : 'bg-[#FAF8F3] border-[#E4DFD4]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#7E22CE]" />
                Email Address
              </span>
              {emp?.email ? (
                emp.email_verified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                    <ShieldAlert className="w-3 h-3" /> Pending Verify
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[10px] font-bold">
                  <ShieldAlert className="w-3 h-3" /> Email Required
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className={`text-sm font-semibold truncate ${!emp?.email ? 'text-amber-900' : 'text-[#1D1D1B]'}`}>
                {emp?.email || 'No email added'}
              </p>
              <button
                type="button"
                onClick={openEditProfile}
                className={
                  !emp?.email
                    ? 'inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-extrabold shadow-xs cursor-pointer shrink-0 animate-pulse'
                    : !emp.email_verified
                      ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-[11px] font-bold cursor-pointer shrink-0'
                      : 'text-[11px] font-bold text-[#536B8A] hover:underline cursor-pointer shrink-0'
                }
              >
                {emp?.email ? (emp.email_verified ? 'Edit' : 'Verify') : '+ Add Email'}
              </button>
            </div>
          </div>
        </div>

        {/* Password & Reset Row */}
        <div className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] space-y-2">
          {(!emp?.email || !emp?.email_verified) && (
            <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Please add and verify your email first before resetting your password.</span>
            </p>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8479] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#B45309]" />
                Login Password
              </span>
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-mono font-bold text-[#1D1D1B]">••••••••</span>
                <span className="text-xs text-[#6B6559]">
                  {emp?.has_custom_password ? 'Personal password set (encrypted)' : 'Default password (encrypted)'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSendPasswordReset}
              disabled={isSendingReset}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#E5C378] text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isSendingReset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
              <span>{isSendingReset ? 'Sending...' : 'Send Password Reset Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
