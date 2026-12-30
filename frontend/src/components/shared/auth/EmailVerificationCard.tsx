import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit2, KeyRound, Loader2, Mail, Send, ShieldAlert, X } from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

interface EmailVerificationCardProps {
  onEmailUpdated?: (email: string, verified: boolean) => void;
  compact?: boolean;
}

export const EmailVerificationCard: React.FC<EmailVerificationCardProps> = ({
  onEmailUpdated,
  compact = false,
}) => {
  const { success, error: toastError } = useToast();
  const [email, setEmail] = useState('');
  const [savedEmail, setSavedEmail] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/api/v1/auth/email-status');
      const em = res.data?.email || '';
      const verified = Boolean(res.data?.email_verified);
      setEmail(em);
      setSavedEmail(em);
      setEmailVerified(verified);
      onEmailUpdated?.(em, verified);
    } catch {
      // Handled gracefully
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@') || !trimmed.includes('.')) {
      toastError('Please enter a valid email address.');
      return;
    }

    try {
      setIsSaving(true);
      setStatusMessage(null);
      const res = await api.put('/api/v1/auth/email', { email: trimmed });
      const verified = Boolean(res.data?.email_verified);
      setSavedEmail(res.data?.email || trimmed);
      setEmailVerified(verified);
      setIsEditing(false);
      setStatusMessage(res.data?.message || 'Email saved.');
      onEmailUpdated?.(res.data?.email || trimmed, verified);
      if (res.data?.verification_sent) {
        success('Email saved & verification link sent via Brevo!');
      } else {
        success(res.data?.message || 'Email saved.');
      }
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to save email.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      setIsResending(true);
      const res = await api.post('/api/v1/auth/send-verification-email');
      setStatusMessage(res.data?.message || 'Verification email sent.');
      success(res.data?.message || 'Verification email sent!');
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to send verification email.');
    } finally {
      setIsResending(false);
    }
  };

  const handleRequestPasswordReset = async () => {
    if (!savedEmail || !emailVerified) {
      const msg = 'Please add and verify your email address first before resetting your password.';
      setStatusMessage(msg);
      toastError(msg);
      return;
    }

    try {
      setIsSendingReset(true);
      const res = await api.post('/api/v1/auth/request-password-reset', {});
      const msg = res.data?.message || `Password reset link sent to ${savedEmail}.`;
      setStatusMessage(msg);
      success(msg);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Failed to send password reset email.';
      setStatusMessage(msg);
      toastError(msg);
    } finally {
      setIsSendingReset(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 rounded-2xl bg-white border border-[#E4DFD4] flex items-center gap-2 text-xs text-[#7C776E]">
        <Loader2 className="w-4 h-4 animate-spin text-[#C6A45C]" />
        <span>Loading email verification status...</span>
      </div>
    );
  }

  return (
    <div className={`bg-white rounded-2xl border border-[#E4DFD4] shadow-sm ${compact ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-4'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4] flex items-center justify-center text-[#536B8A]">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1B]">Email Verification & Password Reset</h3>
            <p className="text-[11px] text-[#7C776E]">Add and verify your email to enable email password reset.</p>
          </div>
        </div>

        {savedEmail ? (
          emailVerified ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold">
              <ShieldAlert className="w-3.5 h-3.5" />
              Not Verified
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold">
            <ShieldAlert className="w-3.5 h-3.5" />
            Email Required
          </span>
        )}
      </div>

      {savedEmail && emailVerified && !isEditing ? (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E4DFD4]">
          <span className="text-xs font-semibold text-[#1D1D1B] truncate">{savedEmail}</span>
          <button
            type="button"
            onClick={() => {
              setEmail(savedEmail);
              setIsEditing(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#EFECE4] border border-[#D8D1C5] text-[#1D1D1B] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
          >
            <Edit2 className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSaveEmail} className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email address (e.g. name@gmail.com)"
            className="flex-1 text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl px-3 py-2.5 text-[#1D1D1B] focus:outline-none focus:border-[#C6A45C]"
            required
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1D1D1B] hover:bg-[#333330] text-[#F5C563] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{savedEmail ? 'Save & Verify' : 'Add & Verify'}</span>
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={() => {
                  setEmail(savedEmail);
                  setIsEditing(false);
                }}
                className="inline-flex items-center justify-center p-2.5 rounded-xl bg-[#FAF8F3] hover:bg-[#EFECE4] border border-[#D8D1C5] text-[#5E5A52] cursor-pointer"
                title="Cancel edit"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </form>
      )}

      {(!savedEmail || !emailVerified) && (
        <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>Please add and verify your email first before resetting your password.</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {savedEmail && !emailVerified && (
          <button
            type="button"
            onClick={handleResendVerification}
            disabled={isResending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isResending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            <span>Resend Verification Email</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleRequestPasswordReset}
          disabled={isSendingReset}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#EFECE4] border border-[#D8D1C5] text-[#1D1D1B] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
        >
          {isSendingReset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5 text-[#C6A45C]" />}
          <span>Send Password Reset Link</span>
        </button>
      </div>

      {statusMessage && (
        <p className="text-xs text-[#5E5A52] bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl px-3 py-2">
          {statusMessage}
        </p>
      )}
    </div>
  );
};
