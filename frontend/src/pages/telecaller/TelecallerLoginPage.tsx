import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User, Eye, EyeOff, Headphones, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import logoImg from '../../assets/siri samruddhi logo.png';

export const TelecallerLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginTelecaller, isAuthenticated, isTelecaller } = useAuth();
  const { success, error: toastError } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && isTelecaller) {
      navigate('/telecaller/dashboard', { replace: true });
    }
  }, [isAuthenticated, isTelecaller, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      setIsLoading(true);
      await loginTelecaller(username, password, rememberMe);
      success('Welcome to the Telecaller Follow-Up Portal!');
      navigate('/telecaller/dashboard', { replace: true });
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Invalid Telecaller credentials.';
      setErrorMsg(msg);
      toastError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white border border-[#E4DFD4] rounded-3xl p-8 shadow-lg space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-[#18181B] border border-[#C5A869]/60 p-1.5 mx-auto flex items-center justify-center shadow-sm">
            <img src={logoImg} alt="Siri Samruddhi Gold Palace" className="w-full h-full object-contain" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF5FF] border border-[#D8B4FE] text-[#7E22CE] text-[11px] font-bold">
            <Headphones className="w-3.5 h-3.5" />
            <span>Telecaller Follow-Up Desk</span>
          </div>
          <h1 className="text-2xl font-black text-[#1D1D1B] tracking-tight">Telecaller Login</h1>
          <p className="text-xs text-[#5E5A52] font-medium">
            Siri Samruddhi Gold Palace • Dedicated Customer Follow-Up Portal
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#1D1D1B]">Telecaller Username</label>
            <div className="relative">
              <User className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter telecaller username"
                required
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-sm font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#1D1D1B]">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#8A8479] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter telecaller password"
                required
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#E4DFD4] bg-[#FAF8F3] text-sm font-semibold text-[#1D1D1B] focus:outline-none focus:border-[#7E22CE]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A8479] hover:text-[#1D1D1B] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#5E5A52] font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-[#D4D4D8]"
            />
            <span>Keep me signed in</span>
          </label>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 rounded-2xl bg-[#7E22CE] hover:bg-[#6B21A8] disabled:opacity-60 text-white font-black text-sm shadow-sm transition-all cursor-pointer"
          >
            {isLoading ? 'Signing in...' : 'Sign In to Telecaller Portal'}
          </button>
        </form>

        <div className="pt-2 border-t border-[#EBE6DC] flex items-center justify-center gap-1.5 text-[11px] text-[#8A8479] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-[#21845F]" />
          <span>Secured Portal • Separate from Showroom Home</span>
        </div>
      </div>
    </div>
  );
};
