import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { Modal } from '../../shared/ui/Modal';
import { Button } from '../../shared/ui/Button';
import { useToast } from '../../../context/ToastContext';
import api from '../../../api/client';
import { EmailVerificationCard } from '../../shared/auth/EmailVerificationCard';

interface HrChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HrChangePasswordModal: React.FC<HrChangePasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { success, error: toastError } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword.trim() || !newPassword.trim()) {
      toastError('Please fill in all password fields.');
      return;
    }
    if (newPassword.trim().length < 6) {
      toastError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      toastError('New password and confirmation do not match.');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.post('/api/v1/hr/change-password', {
        current_password: currentPassword.trim(),
        new_password: newPassword.trim(),
      });
      success('HR password updated successfully.');
      resetForm();
      onClose();
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Failed to update HR password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        resetForm();
        onClose();
      }}
      title="HR Profile & Password"
      size="md"
    >
      <div className="space-y-5">
        <EmailVerificationCard compact />
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#E4DFD4] flex items-center gap-3 text-xs sm:text-sm text-[#4A463F] font-medium">
            <KeyRound className="w-4 h-4 text-[#D97706] shrink-0" />
            <span>Update your HR Central Portal login password.</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
              Current Password *
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A8479] hover:text-[#1D1D1B] cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
              New Password *
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A8479] hover:text-[#1D1D1B] cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4A463F] mb-1.5">
              Confirm New Password *
            </label>
            <input
              type={showNew ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all"
              required
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-[#EFECE3]">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetForm();
                onClose();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Updating...
                </span>
              ) : (
                'Update Password'
              )}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
