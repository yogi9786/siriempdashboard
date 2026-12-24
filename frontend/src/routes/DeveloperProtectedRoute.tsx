import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const DeveloperProtectedRoute: React.FC = () => {
  const { isAuthenticated, isDeveloper, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0B0B0D] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-3 border-[#C6A45C] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-[#E5C378] tracking-wider uppercase">
            Loading Developer Portal...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !isDeveloper) {
    return <Navigate to="/developer/login" replace />;
  }

  return <Outlet />;
};
