import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Menu,
  Clock,
  Shield,
  LogOut,
  Star,
  Bell,
  RotateCcw,
  UserCheck,
  Calendar,
  Compass,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useAdminBranch } from '../../../context/AdminBranchContext';
import { BranchSelector } from '../ui/BranchSelector';
import { SignOutConfirmModal } from '../../shared/auth/SignOutConfirmModal';
import api from '../../../api/client';

interface AdminHeaderProps {
  onToggleMobile?: () => void;
}

interface AdminNotifItem {
  id: string;
  category: 'customer_activity' | 'leave' | 'report_followup';
  title: string;
  subtitle: string;
  assigned_by_name: string;
  status: string;
  date: string;
  timestamp: string;
  route: string;
}

interface AdminNotificationsData {
  total_count: number;
  assigned_pending_count: number;
  pending_activities_count: number;
  pending_outdoor_count: number;
  pending_leaves_count: number;
  report_followup_reminders_count?: number;
  items: AdminNotifItem[];
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({ onToggleMobile }) => {
  const { user, logout } = useAuth();
  const { selectedBranchId } = useAdminBranch();
  const navigate = useNavigate();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [adminNotifs, setAdminNotifs] = useState<AdminNotificationsData | null>(null);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState(false);
  const [seenCount, setSeenCount] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(`admin_notif_seen_count_${user?.id || 'admin'}`) || '0') || 0;
    } catch {
      return 0;
    }
  });
  const notifRef = useRef<HTMLDivElement>(null);

  const fetchAdminNotifications = async () => {
    try {
      setIsLoadingNotifs(true);
      const params: Record<string, any> = {};
      if (selectedBranchId) params.branch_id = selectedBranchId;
      const res = await api.get<AdminNotificationsData>('/api/v1/admin/notifications', { params });
      setAdminNotifs(res.data);
      const total = res.data?.total_count || 0;
      setSeenCount((prev) => {
        if (total < prev) {
          try {
            localStorage.setItem(`admin_notif_seen_count_${user?.id || 'admin'}`, String(total));
          } catch {}
          return total;
        }
        return prev;
      });
    } catch (err) {
      console.error('Failed to fetch admin notifications:', err);
    } finally {
      setIsLoadingNotifs(false);
    }
  };

  useEffect(() => {
    fetchAdminNotifications();
    const interval = setInterval(fetchAdminNotifications, 15000);
    const onInstantRefresh = () => {
      fetchAdminNotifications();
    };
    window.addEventListener('admin-notifications-refresh', onInstantRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('admin-notifications-refresh', onInstantRefresh);
    };
  }, [selectedBranchId, user?.id]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifPopover(false);
      }
    };
    if (showNotifPopover) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showNotifPopover]);

  const unreadCount = Math.max(0, (adminNotifs?.total_count || 0) - seenCount);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <header className="h-16 sm:h-18 bg-[#09090B] border-b border-[#27272A] px-3 sm:px-6 flex items-center justify-between sticky top-0 z-30 shadow-md">
      {/* Left: Mobile Menu Toggle & Title */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          onClick={onToggleMobile}
          className="lg:hidden p-2 rounded-xl text-[#D4D4D8] hover:text-white hover:bg-white/10 border border-[#27272A] transition-colors cursor-pointer"
          title="Open Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FDE68A] px-2 py-0.5 rounded-full bg-[#78350F]/40 border border-[#F59E0B]/40 flex items-center gap-1">
              <Shield className="w-2.5 h-2.5 text-[#FBBF24]" />
              <span>Super Admin HQ</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-semibold text-[#A1A1AA]">
              <Clock className="w-3 h-3 text-[#C084FC]" />
              <span>{todayFormatted}</span>
            </span>
          </div>
          <h2 className="text-xs sm:text-sm font-extrabold text-white tracking-tight hidden lg:block">
            Siri Samruddhi Gold Palace — Admin Dashboard
          </h2>
        </div>
      </div>

      {/* Right: Global Branch Filter, Notifications & Profile */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Staff Points Leaderboard Shortcut */}
        <Link
          to="/admin/dashboard"
          onClick={() => {
            setTimeout(() => {
              const el = document.getElementById('staff-points-ranking');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
            }, 100);
          }}
          className="flex items-center gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-linear-to-r from-[#FEF3C7] to-[#FDE68A] hover:from-[#FDE68A] hover:to-[#FCD34D] text-[#78350F] border border-[#F59E0B]/50 text-xs font-black transition-all shadow-2xs cursor-pointer group shrink-0"
          title="Jump to Staff Points Ranking Leaderboard"
        >
          <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706] group-hover:scale-110 transition-transform" />
          <span className="hidden sm:inline">Points Ranking</span>
          <span className="sm:hidden text-[11px] font-bold">Ranking</span>
        </Link>

        {/* Global Branch Selector Dropdown */}
        <BranchSelector variant="header" />

        {/* Live Admin Notifications Bell */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              const opening = !showNotifPopover;
              setShowNotifPopover(opening);
              if (opening) {
                const total = adminNotifs?.total_count || 0;
                setSeenCount(total);
                try {
                  localStorage.setItem(`admin_notif_seen_count_${user?.id || 'admin'}`, String(total));
                } catch {}
                fetchAdminNotifications();
              }
            }}
            className="relative p-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] hover:border-[#A855F7]/60 text-[#D4D4D8] hover:text-[#E9D5FF] transition-all cursor-pointer shadow-2xs"
            title="Admin Notifications & Assignments"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#EF4444] text-white text-[10px] font-black border border-[#09090B] shadow-xs">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifPopover && (
            <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-full mt-2 w-auto sm:w-96 max-w-[calc(100vw-24px)] bg-white border border-[#E4DFD4] rounded-2xl shadow-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF8F3] border-b border-[#EBE6DC] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#7E22CE]" />
                  <span className="text-xs font-black text-[#1D1D1B] uppercase tracking-wider">
                    Admin Updates &amp; Assignments
                  </span>
                </div>
                <button
                  type="button"
                  onClick={fetchAdminNotifications}
                  className="p-1 rounded-lg hover:bg-white text-[#5E5A52] cursor-pointer"
                  title="Refresh"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isLoadingNotifs ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Quick Pending Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2.5 bg-[#FAF8F3]/60 border-b border-[#EBE6DC] text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPopover(false);
                    navigate('/admin/customer-activities');
                  }}
                  className="p-2 rounded-xl bg-white border border-[#E4DFD4] hover:border-[#7E22CE] cursor-pointer"
                >
                  <div className="text-sm font-black text-[#1D1D1B]">{adminNotifs?.pending_activities_count ?? 0}</div>
                  <div className="text-[10px] font-bold text-[#5E5A52]">Pending Logs</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPopover(false);
                    navigate('/admin/reports');
                  }}
                  className="p-2 rounded-xl bg-white border border-[#E4DFD4] hover:border-[#7E22CE] cursor-pointer"
                >
                  <div className="text-sm font-black text-[#7E22CE]">{adminNotifs?.report_followup_reminders_count ?? 0}</div>
                  <div className="text-[10px] font-bold text-[#5E5A52]">Follow-ups</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPopover(false);
                    navigate('/admin/outdoor-marketing');
                  }}
                  className="p-2 rounded-xl bg-white border border-[#E4DFD4] hover:border-[#21845F] cursor-pointer"
                >
                  <div className="text-sm font-black text-[#21845F]">{adminNotifs?.pending_outdoor_count ?? 0}</div>
                  <div className="text-[10px] font-bold text-[#5E5A52]">Outdoor Logs</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifPopover(false);
                    navigate('/admin/leaves');
                  }}
                  className="p-2 rounded-xl bg-white border border-[#E4DFD4] hover:border-[#D97706] cursor-pointer"
                >
                  <div className="text-sm font-black text-[#D97706]">{adminNotifs?.pending_leaves_count ?? 0}</div>
                  <div className="text-[10px] font-bold text-[#5E5A52]">Pending Leaves</div>
                </button>
              </div>

              {/* Assigned Items List */}
              <div className="max-h-80 overflow-y-auto divide-y divide-[#F0ECE1]">
                {(adminNotifs?.items || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#8A8479]">
                    No items assigned to Admin yet.
                  </div>
                ) : (
                  (adminNotifs?.items || []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setShowNotifPopover(false);
                        navigate(item.route);
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#FAF8F3] transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#F3E8FF] text-[#7E22CE] flex items-center justify-center shrink-0 mt-0.5">
                        {item.category === 'report_followup' ? <Bell className="w-3.5 h-3.5" /> : item.category === 'leave' ? <Calendar className="w-3.5 h-3.5" /> : item.title.includes('Outdoor') ? <Compass className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#1D1D1B] truncate">{item.title}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold shrink-0 ${
                              item.status === 'APPROVED' || item.status === 'COMPLETED'
                                ? 'bg-[#E8F4EE] text-[#21845F]'
                                : item.status === 'REJECTED'
                                ? 'bg-[#FEE2E2] text-[#DC2626]'
                                : item.status === 'FOLLOWED UP'
                                ? 'bg-[#F3E8FF] text-[#7E22CE]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5E5A52] truncate">{item.subtitle}</p>
                        <div className="flex items-center justify-between text-[10px] text-[#7E22CE] font-semibold mt-0.5">
                          <span>Assigned by: {item.assigned_by_name}</span>
                          <span className="text-[#8A8479] font-mono">{item.date}</span>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0 mt-1" />
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Super Admin Profile Pill */}
        <div className="flex items-center gap-2 pl-2 border-l border-[#27272A]">
          <div className="w-8 h-8 rounded-xl bg-linear-to-br from-[#78350F] to-[#D97706] text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-2xs border border-[#FBBF24]/60">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="hidden xl:block text-left">
            <p className="text-xs font-extrabold text-white leading-none">{user?.full_name || 'Super Admin'}</p>
            <p className="text-[10px] text-[#E5C378] font-bold leading-none mt-1">Enterprise Admin</p>
          </div>
          <button
            onClick={() => setShowLogoutConfirm(true)}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F87171] hover:bg-white/10 transition-colors cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      <SignOutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={() => {
          setShowLogoutConfirm(false);
          logout();
        }}
      />
    </header>
  );
};
