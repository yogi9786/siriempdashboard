import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from '../components/shared/ui/LoadingSpinner';

export const EmployeeProtectedRoute: React.FC = () => {
  const { isAuthenticated, isLoading, isEmployee, isSuperAdmin, isHR } = useAuth();

  if (isLoading) {
    return <LoadingSpinner fullPage message="Authenticating employee session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // If a manager, HR, or admin attempts to access employee-only activity page, route them to their own portal
  if (!isEmployee) {
    if (isSuperAdmin) return <Navigate to="/admin/dashboard" replace />;
    if (isHR) return <Navigate to="/hr/dashboard" replace />;
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};
