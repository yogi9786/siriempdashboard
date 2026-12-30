import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import api from '../../../api/client';
import { useToast } from '../../../context/ToastContext';
import logoImg from '../../../assets/siri samruddhi logo.png';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      toastError('Missing password reset token.');
      return;
    }
    if (newPassword.trim().length < 6) {
      toastError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      toastError('Passwords do not match.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await api.post('/api/v1/auth/confirm-password-reset', {
        token,
        new_password: newPassword.trim(),
      });
      setDone(true);
      success(res.data?.message || 'Password updated successfully!');
      setTimeout(() => navigate('/login'), 2000);
    } catch (err: any) {
      toastError(err?.response?.data?.detail || 'Reset link is invalid or expired.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#E4DFD4] shadow-xl p-8 space-y-5">
        <div className="text-center space-y-2">
          <img src={logoImg} alt="Siri Samruddhi" className="w-12 h-12 mx-auto object-contain" />
          <h1 className="text-lg font-bold text-[#1D1D1B]">Set New Password</h1>
          <p className="text-xs text-[#7C776E]">Enter your new password for your verified account.</p>
        </div>

        {done ? (
          <div className="text-center space-y-3 py-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <p className="text-sm font-semibold text-[#1D1D1B]">Password reset complete! Redirecting to login...</p>
            <Link to="/login" className="text-xs font-bold text-[#536B8A] underline">
              Click here if not redirected
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#1D1D1B] mb-1">New Password *</label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl px-3 py-2.5 pr-9"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7C776E] cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1D1D1B] mb-1">Confirm Password *</label>
              <input
                type={showPwd ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full text-xs bg-[#FAF8F3] border border-[#E4DFD4] rounded-xl px-3 py-2.5"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !token}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#1D1D1B] hover:bg-[#333330] text-[#F5C563] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>Save New Password</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
