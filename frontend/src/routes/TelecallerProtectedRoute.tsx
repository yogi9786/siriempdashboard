import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const TelecallerProtectedRoute: React.FC = () => {
  const { isAuthenticated, isTelecaller, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-3 border-[#7E22CE] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-[#5E5A52] tracking-wider uppercase">Loading Telecaller Portal...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !isTelecaller) {
    return <Navigate to="/telecaller/login" replace />;
  }

  return <Outlet />;
};
