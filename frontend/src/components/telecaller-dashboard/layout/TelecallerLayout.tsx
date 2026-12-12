import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Menu, X, Bell, CheckCircle2, Clock, PhoneCall } from 'lucide-react';
import { TelecallerSidebar } from './TelecallerSidebar';
import api from '../../../api/client';

interface ReminderItem {
  id: number;
  customer_name: string;
  phone_number?: string;
  whatsapp_number?: string;
  branch_name?: string;
  call_status: string;
  notes?: string;
  reminder_at?: string;
  is_due: boolean;
}

export const TelecallerLayout: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const navigate = useNavigate();

  const fetchReminders = async () => {
    try {
      const res = await api.get('/api/v1/telecaller/reminders');
      setReminders(res.data?.reminders || []);
      setDueCount(res.data?.due_count || 0);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    fetchReminders();
    const interval = setInterval(fetchReminders, 120000);
    const onUpdated = () => fetchReminders();
    window.addEventListener('telecaller:reminders-updated', onUpdated);
    return () => {
      clearInterval(interval);
      window.removeEventListener('telecaller:reminders-updated', onUpdated);
    };
  }, []);

  const handleMarkReminderDone = async (id: number) => {
    try {
      await api.put(`/api/v1/telecaller/calls/${id}`, { reminder_done: true });
      fetchReminders();
    } catch {
      // silent
    }
  };

  return (
    <div className="flex h-screen bg-[#FAF8F3] text-[#1D1D1B] overflow-hidden font-sans">
      <div className="hidden lg:flex shrink-0">
        <TelecallerSidebar />
      </div>

      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <div
        className={`lg:hidden fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <TelecallerSidebar onCloseMobile={() => setMobileMenuOpen(false)} />
      </div>

      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <header className="h-16 bg-[#18181B] border-b border-[#27272A] flex items-center justify-between px-4 sm:px-6 shrink-0 z-20 shadow-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl text-white hover:bg-white/10 transition-colors"
              title="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="flex items-center gap-2.5">
              <span className="text-xs sm:text-sm font-extrabold text-white tracking-wide flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#A855F7] animate-pulse" />
                <span>Telecaller Follow-Up Portal</span>
              </span>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[#27272A] border border-[#3F3F46] text-[#E5C378] text-[10px] font-bold">
                All Branches Synced
              </span>
            </div>
          </div>

          {/* Notification Bell Icon for Telecaller Reminders */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setRemindersOpen(!remindersOpen)}
              className="relative p-2.5 rounded-xl bg-[#27272A] hover:bg-[#3F3F46] text-white border border-[#3F3F46] transition-colors cursor-pointer"
              title="Call Reminders"
            >
              <Bell className="w-4 h-4 text-[#E5C378]" />
              {reminders.length > 0 && (
                <span
                  className={`absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full text-[10px] font-black flex items-center justify-center ${
                    dueCount > 0 ? 'bg-red-500 text-white animate-bounce' : 'bg-[#7E22CE] text-white'
                  }`}
                >
                  {reminders.length}
                </span>
              )}
            </button>

            {remindersOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E4DFD4] rounded-2xl shadow-xl z-50 overflow-hidden">
                <div className="px-4 py-3 bg-[#FAF8F3] border-b border-[#E4DFD4] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#7E22CE]" />
                    <span className="text-xs font-extrabold text-[#1D1D1B]">
                      Call Reminders ({reminders.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRemindersOpen(false);
                      navigate('/telecaller/pending-calls');
                    }}
                    className="text-[11px] font-bold text-[#7E22CE] hover:underline cursor-pointer"
                  >
                    View Pending Calls
                  </button>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-[#EBE6DC]">
                  {reminders.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#8A8479] font-medium">
                      No pending call reminders right now.
                    </div>
                  ) : (
                    reminders.map((rem) => (
                      <div key={rem.id} className="p-3.5 hover:bg-[#FAF5FF] transition-colors space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#1D1D1B] truncate">
                            {rem.customer_name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                              rem.is_due
                                ? 'bg-[#FEE2E2] text-[#DC2626]'
                                : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {rem.is_due ? 'Due Now' : 'Upcoming'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-[#5E5A52] font-mono">
                          <span className="flex items-center gap-1">
                            <PhoneCall className="w-3 h-3 text-[#7E22CE]" />
                            {rem.whatsapp_number || rem.phone_number || '—'}
                          </span>
                          {rem.reminder_at && (
                            <span className="flex items-center gap-1 text-[10px]">
                              <Clock className="w-3 h-3" />
                              {new Date(rem.reminder_at).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        {rem.notes && (
                          <p className="text-[11px] text-[#5E5A52] line-clamp-2">{rem.notes}</p>
                        )}
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => handleMarkReminderDone(rem.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E8F4EE] hover:bg-[#D1FAE5] text-[#21845F] text-[10px] font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Dismiss Reminder</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
