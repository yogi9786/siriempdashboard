import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, User, Eye, EyeOff, Terminal, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import logoImg from '../../assets/siri samruddhi logo.png';

export const DeveloperLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { loginDeveloper, isAuthenticated, isDeveloper } = useAuth();
  const { success, error: toastError } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated && isDeveloper) {
      navigate('/developer/stock', { replace: true });
    }
  }, [isAuthenticated, isDeveloper, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      setIsLoading(true);
      await loginDeveloper(username, password, rememberMe);
      success('Welcome to the Developer Stock & Billing Portal!');
      navigate('/developer/stock', { replace: true });
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Invalid Developer credentials.';
      setErrorMsg(msg);
      toastError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0B0D] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-[#18181B] border border-[#3F3F46] rounded-3xl p-8 shadow-2xl space-y-6 text-white">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-black border border-[#C5A869]/60 p-1.5 mx-auto flex items-center justify-center shadow-sm">
            <img src={logoImg} alt="Siri Samruddhi Gold Palace" className="w-full h-full object-contain" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#27272A] border border-[#C6A45C]/50 text-[#E5C378] text-[11px] font-bold">
            <Terminal className="w-3.5 h-3.5" />
            <span>Developer & Billing API Console</span>
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">Developer Login</h1>
          <p className="text-xs text-[#A1A1AA] font-medium">
            Full Stock Inventory & Live Billing API Explorer
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#D4D4D8] mb-1.5">
              Developer Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter developer username"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#27272A] border border-[#3F3F46] focus:border-[#C6A45C] focus:outline-none text-sm text-white placeholder-[#71717A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#D4D4D8] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter developer password"
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#27272A] border border-[#3F3F46] focus:border-[#C6A45C] focus:outline-none text-sm text-white placeholder-[#71717A]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white cursor-pointer"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-[#3F3F46] bg-[#27272A]"
            />
            <span>Keep me signed in</span>
          </label>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 rounded-xl bg-[#C6A45C] hover:bg-[#b5934c] text-black font-black text-sm transition-colors cursor-pointer disabled:opacity-60"
          >
            {isLoading ? 'Signing in...' : 'Sign In to Developer Portal'}
          </button>
        </form>
      </div>
    </div>
  );
};
