import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

interface EmployeeResetPasswordModalProps {
  isOpen: boolean;
  employeeName?: string;
  employeeCode?: string;
  onClose: () => void;
}

export const EmployeeResetPasswordModal: React.FC<EmployeeResetPasswordModalProps> = ({
  isOpen,
  employeeName,
  employeeCode,
  onClose,
}) => {
  const { success, error: toastError } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setFormError('');
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cur = currentPassword.trim();
    const nxt = newPassword.trim();
    const conf = confirmPassword.trim();

    if (!cur) {
      setFormError('Please enter your current password.');
      return;
    }
    if (nxt.length < 6) {
      setFormError('New password must be at least 6 characters long.');
      return;
    }
    if (nxt === cur) {
      setFormError('New password must be different from your current password.');
      return;
    }
    if (nxt !== conf) {
      setFormError('New password and confirmation do not match.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await api.post('/api/v1/employee/reset-password', {
        current_password: cur,
        new_password: nxt,
      });
      success(res.data?.message || 'Password updated successfully.');
      resetForm();
      onClose();
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to reset password. Please check your current password.';
      setFormError(String(detail));
      toastError(String(detail));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#18181B] border border-[#3F3F46] text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272A] bg-black/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#27272A] border border-[#C6A45C]/50 flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-[#E5C378]" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-tight text-white">
                Reset Account Password
              </h3>
              <p className="text-[11px] text-[#A1A1AA] font-mono">
                {employeeName ? `${employeeName} • ` : ''}
                {employeeCode || 'Employee'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300">
              {formError}
            </div>
          )}

          {/* Current Password */}
          <div>
            <label className="block text-xs font-bold text-[#D4D4D8] mb-1.5">
              Current Password *
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                autoComplete="current-password"
                className="w-full rounded-xl bg-[#27272A] border border-[#3F3F46] focus:border-[#C6A45C] focus:outline-none px-3.5 py-2.5 pr-10 text-xs font-medium text-white placeholder-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                tabIndex={-1}
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* New Password */}
          <div>
            <label className="block text-xs font-bold text-[#D4D4D8] mb-1.5">
              New Password * <span className="text-[10px] font-normal text-[#A1A1AA]">(min 6 characters)</span>
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new personal password"
                autoComplete="new-password"
                className="w-full rounded-xl bg-[#27272A] border border-[#3F3F46] focus:border-[#C6A45C] focus:outline-none px-3.5 py-2.5 pr-10 text-xs font-medium text-white placeholder-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                tabIndex={-1}
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-bold text-[#D4D4D8] mb-1.5">
              Confirm New Password *
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                className="w-full rounded-xl bg-[#27272A] border border-[#3F3F46] focus:border-[#C6A45C] focus:outline-none px-3.5 py-2.5 pr-10 text-xs font-medium text-white placeholder-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                tabIndex={-1}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#27272A]/70 border border-[#3F3F46] px-3 py-2 text-[11px] text-[#A1A1AA]">
            <ShieldCheck className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
            <span>
              This updates only your personal login password. Use your new password the next time you sign in.
            </span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] border border-[#3F3F46] text-xs font-bold text-[#D4D4D8] transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-xs font-black text-black transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Updating...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Update Password</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
