import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  PhoneCall,
  CheckCircle2,
  Clock,
  LogOut,
  Headphones,
  ClipboardList,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { SignOutConfirmModal } from '../../shared/auth/SignOutConfirmModal';
import logoImg from '../../../assets/siri samruddhi logo.png';

interface TelecallerSidebarProps {
  onCloseMobile?: () => void;
}

export const TelecallerSidebar: React.FC<TelecallerSidebarProps> = ({ onCloseMobile }) => {
  const { user, logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const navItems = [
    {
      to: '/telecaller/dashboard',
      label: 'Customer Follow-Ups',
      icon: LayoutDashboard,
    },
    {
      to: '/telecaller/call-activities',
      label: 'Call Activities',
      icon: PhoneCall,
    },
    {
      to: '/telecaller/attended-calls',
      label: 'Attended Calls',
      icon: CheckCircle2,
    },
    {
      to: '/telecaller/pending-calls',
      label: 'Pending Calls',
      icon: Clock,
    },
    {
      to: '/telecaller/feedback-responses',
      label: 'Feedback Responses',
      icon: ClipboardList,
    },
  ];

  return (
    <aside className="w-64 bg-black text-white flex flex-col h-full border-r border-[#27272A] select-none shadow-2xs">
      {/* Brand Header */}
      <div className="h-18 px-4 bg-black flex items-center border-b border-[#27272A]">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-linear-to-br from-[#27272A] to-[#1F1F23] border border-[#C5A869]/50 p-1 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src={logoImg}
              alt="Siri Samruddhi Gold Palace"
              className="w-full h-full object-contain scale-105"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xs sm:text-[13px] font-extrabold uppercase tracking-wider text-white truncate">
              Siri Samruddhi
            </h1>
            <p className="text-[11px] font-bold text-[#E5C378] tracking-wide truncate flex items-center gap-1">
              <Headphones className="w-3 h-3 text-[#E5C378]" />
              <span>Telecaller Portal</span>
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <div className="px-3 py-1 text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wider flex items-center justify-between">
          <span>Follow-Up Desk</span>
          <span className="text-[9px] text-[#E5C378] font-bold bg-[#27272A] px-1.5 py-0.5 rounded-sm border border-[#3F3F46]">
            CALLS
          </span>
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 relative group ${
                  isActive
                    ? 'bg-[#2E1065]/70 text-[#F3E8FF] font-bold border-l-[3px] border-l-[#A855F7] border border-[#7E22CE]/40 shadow-xs pl-2.5'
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
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="truncate">{item.label}</span>
                  {isActive && <div className="w-1.5 h-1.5 rounded-full bg-[#C084FC] ml-auto" />}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-[#27272A] bg-black">
        <div className="flex items-center justify-between px-2.5 py-2 bg-[#222226] rounded-xl border border-[#2E2E33]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-linear-to-br from-[#3B0764] to-[#7E22CE] text-white flex items-center justify-center font-extrabold text-xs shrink-0 border border-[#C084FC]/50">
              {(user?.full_name || 'T').charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{user?.full_name || 'Telecaller'}</p>
              <p className="text-[10px] text-[#E5C378] font-bold truncate">Follow-Up Executive</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            title="Sign out"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F87171] hover:bg-white/10 transition-colors cursor-pointer"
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
    </aside>
  );
};
