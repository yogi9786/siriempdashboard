import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import api from '../../../api/client';
import logoImg from '../../../assets/siri samruddhi logo.png';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing verification token.');
      return;
    }

    api
      .post('/api/v1/auth/verify-email', { token })
      .then((res) => {
        setStatus('success');
        setMessage(res.data?.message || 'Email verified successfully!');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err?.response?.data?.detail || 'Verification link is invalid or expired.');
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#E4DFD4] shadow-xl p-8 text-center space-y-5">
        <img src={logoImg} alt="Siri Samruddhi" className="w-14 h-14 mx-auto object-contain" />
        {status === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 animate-spin text-[#C6A45C] mx-auto" />
            <h1 className="text-lg font-bold text-[#1D1D1B]">Verifying Email</h1>
          </>
        )}
        {status === 'success' && (
          <>
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h1 className="text-lg font-bold text-[#1D1D1B]">Email Verified</h1>
          </>
        )}
        {status === 'error' && (
          <>
            <XCircle className="w-12 h-12 text-red-600 mx-auto" />
            <h1 className="text-lg font-bold text-[#1D1D1B]">Verification Failed</h1>
          </>
        )}
        <p className="text-sm text-[#5E5A52]">{message}</p>
        <Link
          to="/login"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#1D1D1B] text-[#F5C563] text-xs font-bold hover:bg-[#333330]"
        >
          Go to Login
        </Link>
      </div>
    </div>
  );
};
