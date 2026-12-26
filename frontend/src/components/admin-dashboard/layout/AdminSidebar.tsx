import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Users,
  Award,
  UserCheck,
  Star,
  Shirt,
  Compass,
  FileText,
  FileSpreadsheet,
  ShieldCheck,
  Settings,
  LogOut,
  ChevronDown,
  ChevronRight,
  Shield,
  Layers,
  Sparkles,
  ArrowUpRight,
  MessageSquare,
  ClipboardList,
  IndianRupee,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { SignOutConfirmModal } from '../../shared/auth/SignOutConfirmModal';
import logoImg from '../../../assets/siri samruddhi logo.png';

interface AdminSidebarProps {
  onCloseMobile?: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({ onCloseMobile }) => {
  const { user, logout } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId } = useAdminBranch();
  const location = useLocation();
  const navigate = useNavigate();

  const [branchesOpen, setBranchesOpen] = useState(
    location.pathname.startsWith('/admin/branches')
  );
  const [peopleOpen, setPeopleOpen] = useState(
    location.pathname.startsWith('/admin/managers') ||
    location.pathname.startsWith('/admin/employees') ||
    location.pathname.startsWith('/admin/performance') ||
    location.pathname.startsWith('/admin/customer-logs') ||
    location.pathname.startsWith('/admin/outdoor-customers')
  );
  const [opsOpen, setOpsOpen] = useState(
    location.pathname.startsWith('/admin/customers') ||
    location.pathname.startsWith('/admin/customer-activities') ||
    location.pathname.startsWith('/admin/gold-schemes') ||
    location.pathname.startsWith('/admin/outdoor-marketing') ||
    location.pathname.startsWith('/admin/google-reviews') ||
    location.pathname.startsWith('/admin/feedback-responses') ||
    location.pathname.startsWith('/admin/attire') ||
    location.pathname.startsWith('/admin/gallery')
  );
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  return (
    <aside className="w-64 bg-black text-white flex flex-col h-full border-r border-[#27272A] select-none shadow-2xs">
      {/* Brand Header */}
      <div className="h-18 px-4 bg-black flex items-center border-b border-[#27272A]">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-linear-to-br from-[#27272A] to-[#1F1F23] border border-[#C5A869]/60 p-1 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src={logoImg}
              alt="Siri Samruddhi Gold Palace"
              className="w-full h-full object-contain scale-105"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-[13px] font-extrabold uppercase tracking-wider text-white truncate flex items-center gap-1.5">
              <span>Siri Samruddhi</span>
            </h1>
            <p className="text-[11px] font-bold text-[#E5C378] tracking-wide truncate flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5 text-[#E5C378]" />
              <span>Enterprise Admin</span>
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-3 overflow-y-auto custom-scrollbar">
        {/* ---------------- MAIN SECTION ---------------- */}
        <div className="space-y-1">
          <div className="px-3 py-1 text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider flex items-center justify-between">
            <span>Enterprise Main</span>
            <span className="text-[9px] text-[#E5C378] font-bold bg-[#27272A] px-1.5 py-0.5 rounded-sm border border-[#3F3F46]">
              HQ
            </span>
          </div>

          <NavLink
            to="/admin/dashboard"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 group ${
                isActive
                  ? 'bg-[#2E1065]/80 text-[#F3E8FF] font-bold border-l-[3px] border-l-[#A855F7] border border-[#7E22CE]/50 shadow-xs pl-2.5'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#3B0764] text-[#D8B4FE] border border-[#7E22CE]/60 shadow-2xs'
                      : 'bg-[#27272A] text-[#C084FC] group-hover:bg-[#3F3F46]'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                </div>
                <span>Dashboard</span>
                {isActive && <div className="w-1.5 h-1.5 rounded-full bg-[#C084FC] ml-auto" />}
              </>
            )}
          </NavLink>

          <NavLink
            to="/admin/performance"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 group ${
                isActive
                  ? 'bg-[#064E3B]/80 text-[#D1FAE5] font-bold border-l-[3px] border-l-[#10B981] border border-[#059669]/50 shadow-xs pl-2.5'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#065F46] text-[#A7F3D0] border border-[#10B981]/50 shadow-2xs'
                      : 'bg-[#27272A] text-[#34D399] group-hover:bg-[#3F3F46]'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                </div>
                <span>Performance Scoring</span>
                {isActive && <div className="w-1.5 h-1.5 rounded-full bg-[#10B981] ml-auto" />}
              </>
            )}
          </NavLink>
        </div>

        {/* ---------------- BRANCHES SECTION ---------------- */}
        <div className="space-y-1">
          <button
            onClick={() => setBranchesOpen(!branchesOpen)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              location.pathname.startsWith('/admin/branches')
                ? 'bg-[#1E293B]/80 text-[#E2E8F0] font-bold border-l-[3px] border-l-[#60A5FA] border border-[#3B82F6]/30 shadow-xs pl-2.5'
                : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  location.pathname.startsWith('/admin/branches')
                    ? 'bg-[#1E3A8A] text-[#93C5FD] border border-[#3B82F6]/40'
                    : 'bg-[#27272A] text-[#93C5FD]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
              </div>
              <span>Branches (3)</span>
            </div>
            {branchesOpen ? (
              <ChevronDown className="w-4 h-4 text-[#A1A1AA]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#A1A1AA]" />
            )}
          </button>

          {branchesOpen && (
            <div className="pl-6 pr-1 py-1 space-y-1 animate-in fade-in slide-in-from-top-1">
              <NavLink
                to="/admin/branches"
                end
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive ? 'bg-[#3B82F6] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                  }`
                }
              >
                <Layers className="w-3 h-3" />
                <span>All Branches Overview</span>
              </NavLink>

              {branches.map((b) => (
                <NavLink
                  key={b.id}
                  to={`/admin/branches/${b.id}`}
                  onClick={() => {
                    setSelectedBranchId(b.id);
                    if (onCloseMobile) onCloseMobile();
                  }}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      isActive ? 'bg-[#3B82F6] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                    }`
                  }
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#60A5FA]" />
                  <span className="truncate">{b.name}</span>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        {/* ---------------- PEOPLE SECTION ---------------- */}
        <div className="space-y-1">
          <button
            onClick={() => setPeopleOpen(!peopleOpen)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              peopleOpen
                ? 'text-[#E2E8F0] font-bold'
                : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-[#27272A] text-[#FBBF24] flex items-center justify-center shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <span>People & Staff</span>
            </div>
            {peopleOpen ? (
              <ChevronDown className="w-4 h-4 text-[#A1A1AA]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#A1A1AA]" />
            )}
          </button>

          {peopleOpen && (
            <div className="pl-6 pr-1 py-1 space-y-1 animate-in fade-in slide-in-from-top-1">
              <NavLink
                to="/admin/managers"
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive ? 'bg-[#D97706] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                  }`
                }
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Showroom Managers</span>
              </NavLink>

              <NavLink
                to="/admin/employees"
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive ? 'bg-[#D97706] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                  }`
                }
              >
                <Users className="w-3.5 h-3.5" />
                <span>Employees Directory</span>
              </NavLink>

              <NavLink
                to="/admin/performance"
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive ? 'bg-[#D97706] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                  }`
                }
              >
                <Award className="w-3.5 h-3.5" />
                <span>Staff Leaderboard</span>
              </NavLink>
            </div>
          )}
        </div>

        {/* ---------------- INDEPENDENT OPERATIONS & APPROVAL PAGES ---------------- */}
        <div className="pt-2 border-t border-[#27272A] space-y-1.5">
          <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
            Approvals &amp; Operations
          </div>

          <NavLink
            to="/admin/customer-activities"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-[#064E3B]/80 text-[#D1FAE5] border-l-[3px] border-l-[#10B981] border border-[#059669]/50 shadow-xs'
                  : 'text-[#D1FAE5] bg-[#064E3B]/25 hover:bg-[#064E3B]/50 border border-[#059669]/30'
              }`
            }
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-[#34D399] shrink-0" />
              <span className="truncate">Customer Logs Review</span>
            </div>
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#059669]/50 text-[#D1FAE5] border border-[#10B981]/40 uppercase tracking-wider shrink-0">
              Approve
            </span>
          </NavLink>

          <NavLink
            to="/admin/leaves"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-[#2E1065]/80 text-[#F3E8FF] border-l-[3px] border-l-[#A855F7] border border-[#7E22CE]/50 shadow-xs'
                  : 'text-[#E9D5FF] bg-[#2E1065]/30 hover:bg-[#2E1065]/55 border border-[#7E22CE]/30'
              }`
            }
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-4 h-4 text-[#C084FC] shrink-0" />
              <span className="truncate">Leave Requests</span>
            </div>
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#7E22CE]/50 text-[#F3E8FF] border border-[#A855F7]/40 uppercase tracking-wider shrink-0">
              Approvals
            </span>
          </NavLink>

          <NavLink
            to="/admin/customers"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <UserCheck className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Customer Details</span>
          </NavLink>

          <NavLink
            to="/admin/scheme-management"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <Award className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Scheme Management</span>
          </NavLink>

          <NavLink
            to="/admin/revenue"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#064E3B]/80 text-[#D1FAE5] font-bold border-l-[3px] border-l-[#10B981] border border-[#059669]/50'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <IndianRupee className="w-4 h-4 text-[#34D399] shrink-0" />
            <span className="truncate">Revenue Analytics</span>
          </NavLink>

          <NavLink
            to="/admin/customer-logs"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <FileSpreadsheet className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Showroom Customer Logs</span>
          </NavLink>

          <NavLink
            to="/admin/reports"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                isActive
                  ? 'bg-[#2E1065]/80 text-[#F3E8FF] border-l-[3px] border-l-[#A855F7] border border-[#7E22CE]/50 shadow-xs'
                  : 'text-[#E9D5FF] bg-[#2E1065]/30 hover:bg-[#2E1065]/55 border border-[#7E22CE]/30'
              }`
            }
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-[#C084FC] shrink-0" />
              <span className="truncate">Customer Reports</span>
            </div>
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#7E22CE]/50 text-[#F3E8FF] border border-[#A855F7]/40 uppercase tracking-wider shrink-0">
              Follow-ups
            </span>
          </NavLink>

          <NavLink
            to="/admin/outdoor-marketing"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <Compass className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Outdoor Marketing</span>
          </NavLink>

          <NavLink
            to="/admin/outdoor-customers"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <Compass className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Outdoor Customer Leads</span>
          </NavLink>

          <NavLink
            to="/admin/google-reviews"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#78350F]/70 text-[#FEF3C7] font-bold border-l-[3px] border-l-[#F59E0B] border border-[#D97706]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <Star className="w-4 h-4 text-[#FBBF24] shrink-0" />
            <span className="truncate">Google Reviews &amp; Ratings</span>
          </NavLink>

          <NavLink
            to="/admin/feedback-responses"
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-[#2E1065]/70 text-[#F3E8FF] font-bold border-l-[3px] border-l-[#A855F7] border border-[#7E22CE]/40'
                  : 'text-[#D4D4D8] hover:text-white hover:bg-white/5'
              }`
            }
          >
            <ClipboardList className="w-4 h-4 text-[#C084FC] shrink-0" />
            <span className="truncate">Feedback Form DB</span>
          </NavLink>
        </div>
      </nav>

      {/* Super Admin User Footer */}
      <div className="p-3 border-t border-[#27272A] bg-black">
        <div className="flex items-center justify-between px-2.5 py-2 bg-[#222226] rounded-xl border border-[#2E2E33] shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-linear-to-br from-[#78350F] to-[#D97706] text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-xs border border-[#FBBF24]/60">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{user?.full_name || 'Super Admin'}</p>
              <p className="text-[10px] text-[#E5C378] font-bold truncate">Enterprise Control</p>
            </div>
          </div>
          <button
            onClick={() => setShowLogoutConfirm(true)}
            title="Sign out of Enterprise Admin"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F87171] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sign Out Confirmation Modal */}
      <SignOutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          logout();
          navigate('/admin/login');
        }}
      />
    </aside>
  );
};
