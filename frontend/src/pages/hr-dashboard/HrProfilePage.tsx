import React, { useState, useEffect } from 'react';
import {
  User as UserIcon,
  Mail,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Send,
  RefreshCw,
  Edit2,
  Building2,
  Save,
} from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { HrChangePasswordModal } from '../../components/hr-dashboard/layout/HrChangePasswordModal';

interface HrProfileData {
  id: number;
  username: string;
  full_name: string;
  email: string;
  email_verified: boolean;
  role: string;
  branch_id: number;
  branch_code: string;
  branch_name: string;
  is_active: boolean;
  created_at?: string | null;
}

export const HrProfilePage: React.FC = () => {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();

  const [profile, setProfile] = useState<HrProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Edit Profile state
  const [fullName, setFullName] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Email verification state
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);

  const fetchProfile = async () => {
    try {
      setIsLoading(true);
      const [meRes, emailRes] = await Promise.all([
        api.get<HrProfileData>('/api/v1/hr/me'),
        api.get('/api/v1/auth/email-status').catch(() => ({ data: null })),
      ]);
      const data = meRes.data;
      const emailData = emailRes?.data;
      const merged: HrProfileData = {
        ...data,
        email: emailData?.email ?? data.email ?? '',
        email_verified: emailData?.email_verified ?? data.email_verified ?? false,
      };
      setProfile(merged);
      setFullName(merged.full_name || '');
      setEmailInput(merged.email || '');
      setIsEditingEmail(!merged.email);
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to load HR profile.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toastError('Full name cannot be empty.');
      return;
    }
    try {
      setIsSavingProfile(true);
      const res = await api.put('/api/v1/hr/me', { full_name: fullName.trim() });
      setProfile((prev) => (prev ? { ...prev, full_name: res.data.full_name } : prev));
      success(res.data?.message || 'HR profile updated successfully.');
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to update HR profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim();
    if (!cleaned) {
      toastError('Please enter a valid email address.');
      return;
    }
    try {
      setIsSavingEmail(true);
      const res = await api.put('/api/v1/auth/email', { email: cleaned });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              email: res.data.email,
              email_verified: Boolean(res.data.email_verified),
            }
          : prev
      );
      setIsEditingEmail(false);
      success(res.data?.message || 'Verification email sent. Please check your inbox.');
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to save email.');
    } finally {
      setIsSavingEmail(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      setIsResending(true);
      const res = await api.post('/api/v1/auth/resend-verification');
      success(res.data?.message || 'Verification email re-sent.');
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to resend verification email.');
    } finally {
      setIsResending(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!profile?.email || !profile?.email_verified) {
      toastError('Please add and verify your email first before resetting your password.');
      return;
    }
    try {
      setIsSendingReset(true);
      const res = await api.post('/api/v1/auth/request-password-reset', {});
      success(res.data?.message || 'Password reset link sent to your verified email.');
    } catch (err: any) {
      toastError(err.response?.data?.detail || 'Failed to send password reset link.');
    } finally {
      setIsSendingReset(false);
    }
  };

  const displayName = profile?.full_name || user?.full_name || 'HR Manager';
  const displayUsername = profile?.username || user?.username || 'hr_admin';
  const isVerified = Boolean(profile?.email_verified);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-[#18181B] text-white rounded-3xl p-5 sm:p-7 shadow-lg border border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-[#F5C563] to-[#D97706] text-[#18181B] flex items-center justify-center font-black text-xl sm:text-2xl shadow-md shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight truncate">{displayName}</h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F5C563]/15 text-[#F5C563] border border-[#F5C563]/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                HR Admin
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs sm:text-sm text-[#A1A1AA]">
              <span>@{displayUsername}</span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#F5C563]" />
                All Showrooms (Yelahanka, Kolar, Udupi)
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchProfile}
          disabled={isLoading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Edit Profile */}
        <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-[#EFECE3]">
            <div className="w-10 h-10 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#536B8A] flex items-center justify-center shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#1D1D1B]">Profile Details</h2>
              <p className="text-xs text-[#6B6559]">View and update your HR account information</p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
                  Login Username
                </label>
                <input
                  type="text"
                  disabled
                  value={displayUsername}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-sm font-medium text-[#6B6559] cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
                  Portal Access
                </label>
                <input
                  type="text"
                  disabled
                  value="HR Management Portal"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-sm font-medium text-[#6B6559] cursor-not-allowed"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingProfile ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 2: Email Verification & Password Reset */}
        <div className="bg-white border border-[#E4DFD4] rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#EFECE3]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] text-[#21845F] flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#1D1D1B]">Email & Security</h2>
                <p className="text-xs text-[#6B6559]">Verify your email for password reset & alerts</p>
              </div>
            </div>

            {profile?.email && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                  isVerified
                    ? 'bg-[#E8F4EE] text-[#21845F] border border-[#C5E3D5]'
                    : 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                }`}
              >
                {isVerified ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verified</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Pending Verify</span>
                  </>
                )}
              </span>
            )}
          </div>

          {!isEditingEmail && profile?.email ? (
            <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#6B6559]">Registered Email</p>
                <p className="text-sm font-semibold text-[#1D1D1B] truncate mt-0.5">{profile.email}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isVerified && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isResending}
                    className="px-3 py-1.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isResending ? 'Sending...' : 'Verify Email'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingEmail(true)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#DCD6CA] hover:bg-[#F2EDE4] text-xs font-semibold text-[#1D1D1B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveEmail} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="hr@sirisamruddhigold.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all"
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                {profile?.email && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingEmail(false);
                      setEmailInput(profile.email);
                    }}
                    className="px-4 py-2 rounded-xl bg-white border border-[#DCD6CA] text-xs font-semibold text-[#5E5A52] hover:bg-[#FAF8F3] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingEmail}
                  className="px-4 py-2 rounded-xl bg-[#21845F] hover:bg-[#1A6B4C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSavingEmail ? 'Sending Link...' : 'Save & Send Verification Link'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Password Section */}
          <div className="pt-4 border-t border-[#EFECE3] space-y-3">
            {!isVerified && (
              <div className="p-3 rounded-xl bg-[#FEF3C7]/60 border border-[#FDE68A] text-xs font-medium text-[#92400E]">
                Please add and verify your email first before resetting your password via email.
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={handleSendPasswordReset}
                disabled={isSendingReset || !isVerified}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F2EDE4] border border-[#DCD6CA] text-xs font-semibold text-[#1D1D1B] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Mail className="w-4 h-4 text-[#536B8A]" />
                <span>{isSendingReset ? 'Sending Reset Link...' : 'Send Password Reset Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(true)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#F5C563]" />
                <span>Change Password</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <HrChangePasswordModal
        isOpen={showChangePasswordModal}
        onClose={() => setShowChangePasswordModal(false)}
      />
    </div>
  );
};
