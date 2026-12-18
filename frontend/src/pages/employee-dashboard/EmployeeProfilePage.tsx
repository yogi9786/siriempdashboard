import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, RefreshCw } from 'lucide-react';
import api from '../../api/client';
import { AttireRecord, FormMedia } from '../../types';
import { useAuth } from '../../context/AuthContext';
import {
  EmployeeProfileTab,
  EmployeePerformanceData,
} from './components/EmployeeProfileTab';
import { EmployeeResetPasswordModal } from './components/EmployeeResetPasswordModal';
import logoImg from '../../assets/siri samruddhi logo.png';

export const EmployeeProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [performance, setPerformance] = useState<EmployeePerformanceData | null>(null);
  const [attireRecords, setAttireRecords] = useState<AttireRecord[]>([]);
  const [uploadedForms, setUploadedForms] = useState<FormMedia[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isResetPwdOpen, setIsResetPwdOpen] = useState<boolean>(false);

  const fetchProfileData = async () => {
    try {
      setIsLoading(true);
      const [perfRes, attireRes, formsRes] = await Promise.allSettled([
        api.get<EmployeePerformanceData>('/api/v1/employee/performance'),
        api.get<AttireRecord[]>('/api/v1/employee/attire'),
        api.get<FormMedia[]>('/api/v1/employee/forms'),
      ]);
      if (perfRes.status === 'fulfilled') setPerformance(perfRes.value.data);
      if (attireRes.status === 'fulfilled') setAttireRecords(attireRes.value.data || []);
      if (formsRes.status === 'fulfilled') setUploadedForms(formsRes.value.data || []);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProfileData();
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex flex-col text-[#1D1D1B]">
      {/* Sticky Obsidian Header */}
      <header className="sticky top-0 z-30 bg-black text-white border-b border-[#27272A] shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/employee/activity')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] border border-[#3F3F46] hover:border-[#C6A45C]/60 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
              aria-label="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4 text-[#E5C378]" />
              <span className="hidden xs:inline">Back</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#27272A] border border-[#C6A45C]/40 flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={logoImg}
                  alt="Siri Samruddhi"
                  className="w-5 h-5 sm:w-6 sm:h-6 object-contain"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-black tracking-tight truncate leading-tight">
                  My Profile
                </h1>
                <p className="text-[10px] text-[#E5C378] font-mono font-bold truncate leading-tight">
                  {performance?.employee.employee_code || user?.employee_code || 'STAFF'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsResetPwdOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] border border-[#C6A45C]/50 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
              title="Reset your login password"
            >
              <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E5C378]" />
              <span>Reset Password</span>
            </button>

            <button
              type="button"
              onClick={fetchProfileData}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] border border-[#3F3F46] text-xs font-bold text-[#E5C378] transition-all cursor-pointer shrink-0 disabled:opacity-60"
              title="Refresh profile data"
            >
              <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 overflow-x-hidden">
        <EmployeeProfileTab
          performance={performance}
          attireRecords={attireRecords}
          uploadedForms={uploadedForms}
          isLoading={isLoading}
          onRefresh={fetchProfileData}
        />
      </main>

      <EmployeeResetPasswordModal
        isOpen={isResetPwdOpen}
        employeeName={performance?.employee.full_name || user?.full_name}
        employeeCode={performance?.employee.employee_code || user?.employee_code}
        onClose={() => setIsResetPwdOpen(false)}
      />
    </div>
  );
};
