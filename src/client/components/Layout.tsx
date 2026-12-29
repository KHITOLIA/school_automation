import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { clearAuth, getStoredUser, api } from '../lib/api';
import { InstallAppButton } from '../components/InstallAppButton';
import { BrandLogo } from '../components/BrandLogo';

type UserRole = 'admin' | 'teacher' | 'admission' | 'accounts';

const navGroups: Array<{
  label: string;
  items: Array<{ to: string; label: string; icon: any; end?: boolean; roles: UserRole[] }>;
}> = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['admin', 'teacher', 'admission', 'accounts'] },
      { to: '/whatsapp', label: 'Messaging & Inbox', icon: MessageSquareText, roles: ['admin', 'admission'] },
      { to: '/admissions', label: 'Admission Leads', icon: UserPlus, roles: ['admin', 'admission'] },
    ],
  },
  {
    label: 'Academics & Desk',
    items: [
      { to: '/students', label: 'Students & Parents', icon: Users, roles: ['admin', 'teacher', 'admission', 'accounts'] },
      { to: '/attendance', label: 'Attendance & Leaves', icon: ClipboardCheck, roles: ['admin', 'teacher'] },
      { to: '/homework', label: 'Daily Homework', icon: BookOpen, roles: ['admin', 'teacher'] },
      { to: '/exams', label: 'Exams & Worksheets', icon: CalendarClock, roles: ['admin', 'teacher'] },
      { to: '/notices', label: 'Diary, Notices & PTM', icon: Bell, roles: ['admin', 'teacher'] },
      { to: '/results', label: 'Results & Marks', icon: Award, roles: ['admin', 'teacher'] },
      { to: '/fees', label: 'Fees & Reminders', icon: CreditCard, roles: ['admin', 'accounts'] },
      { to: '/gate-pass', label: 'Early Pickup & Gate', icon: ShieldCheck, roles: ['admin', 'admission', 'teacher'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/logs', label: 'Delivery Logs', icon: Activity, roles: ['admin', 'accounts'] },
      { to: '/settings', label: 'School & API Setup', icon: Settings, roles: ['admin'] },
    ],
  },
];

export const Layout: React.FC = () => {
  const navigate = useNavigate();
  const user = getStoredUser();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [waStatus, setWaStatus] = useState<{
    provider: string;
    configured: boolean;
    recentFailures?: Array<{ id: number; category: string; phone_last4: string; error_message: string }>;
  } | null>(null);
  const [dismissedFailureId, setDismissedFailureId] = useState<number>(() => {
    const raw = localStorage.getItem('edupulse_dismissed_wa_failure_id');
    return raw ? Number(raw) || 0 : 0;
  });

  useEffect(() => {
    api
      .get('/api/whatsapp/status')
      .then((res) => setWaStatus(res))
      .catch(() => {});
  }, []);

  const latestFailure = waStatus?.recentFailures?.[0];
  const showFailureAlert =
    user?.role === 'admin' && Boolean(latestFailure && latestFailure.id > dismissedFailureId);

  const roleItems = navGroups.flatMap((g) =>
    g.items.filter((item) => !user?.role || item.roles.includes(user.role))
  );
  const mobileQuickTabs = roleItems.slice(0, 4);

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
  };

  const handleRunAutomations = async () => {
    setRunningAuto(true);
    setToast(null);
    try {
      const res = await api.post('/api/automations/run-now');
      setToast(`Automation sweep complete: ${res.totalSent} WhatsApp messages dispatched (${res.summary})`);
      setTimeout(() => setToast(null), 6000);
    } catch (err: any) {
      setToast(`Error: ${err?.message || 'Could not run automation'}`);
    } finally {
      setRunningAuto(false);
    }
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#465348] text-[#F4EDE0] border-r border-[#F4EDE0]/15 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="px-5 py-4 border-b border-[#F4EDE0]/15 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div>
            <div className="font-bold text-sm text-[#FAF5EB] tracking-tight">EduPulse</div>
            <div className="text-[11px] text-[#CBD5C9] font-medium">School Operations</div>
          </div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden text-[#E3EAE0] hover:text-white cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups
          .map((group) => ({
            ...group,
            items: group.items.filter((item) => !user?.role || item.roles.includes(user.role)),
          }))
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <div key={group.label}>
              <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#CBD5C9]">
                {group.label}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition ${
                        isActive
                          ? 'bg-[#72182E] text-[#FAF5EB] border border-[#8E2640] shadow-xs font-semibold'
                          : 'text-[#F0E9DC] hover:text-[#FAF5EB] hover:bg-[#FAF5EB]/10'
                      }`
                    }
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
      </nav>

      <div className="p-4 border-t border-[#F4EDE0]/15 bg-[#3F4B41]/85">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#FAF5EB] truncate">{user?.name || 'Staff User'}</div>
            <div className="text-[11px] text-[#D1D8CE] capitalize">{user?.role || 'admin'}</div>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg text-[#E3EAE0] hover:text-[#FAF5EB] hover:bg-[#72182E] transition cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="ep-shell min-h-screen w-full max-w-full flex overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-[#232B24]/70" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col w-full min-w-0">
        <header className="sticky top-0 z-30 w-full bg-[#4E5C50]/95 backdrop-blur border-b border-[#F4EDE0]/15 text-[#FAF5EB] pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:px-8 min-h-14 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#F4EDE0]/30 bg-[#F4EDE0]/15 text-[#FAF5EB] hover:bg-[#F4EDE0]/25 active:scale-95 transition cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex sm:hidden items-center gap-1.5 min-w-0">
              <BrandLogo size="xs" />
              <span className="text-xs font-bold text-[#FAF5EB] whitespace-nowrap">EduPulse</span>
            </div>
            {waStatus?.configured && waStatus?.provider !== 'simulator' ? (
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-[#1E2720] bg-[#F5EFE3] border border-[#D4CBB8] px-3 py-1 rounded-md">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                <span>WhatsApp Connected ({waStatus.provider.toUpperCase()})</span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-[#1E2720] bg-[#F5EFE3] border border-[#D4CBB8] px-3 py-1 rounded-md">
                <span className="w-2 h-2 rounded-full bg-amber-600" />
                <span>
                  {waStatus?.provider && waStatus.provider !== 'simulator'
                    ? `${waStatus.provider.toUpperCase()} Incomplete — Check Settings`
                    : 'Sandbox Mode · Configure WhatsApp in Settings'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <InstallAppButton variant="header" />
            {(user?.role === 'admin' || user?.role === 'accounts') && (
              <button
                onClick={handleRunAutomations}
                disabled={runningAuto}
                className="ep-keep-status inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-1.5 rounded-lg bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-semibold transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{runningAuto ? 'Running...' : 'Run Scheduled Jobs'}</span>
                <span className="sm:hidden">{runningAuto ? 'Running...' : 'Run Jobs'}</span>
              </button>
            )}
          </div>
        </header>

        {toast && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-2.5 rounded-lg bg-[#5D1225] border border-[#F4EDE0]/20 text-[#FAF5EB] text-xs font-medium flex items-center justify-between">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-[#F4EDE0]/80 hover:text-white ml-4 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showFailureAlert && latestFailure && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-2.5 rounded-lg bg-[#F5EFE3] border border-[#72182E]/35 border-l-[3px] border-l-[#72182E] text-[#5D1225] text-xs font-medium flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#72182E]" />
              <span>
                <strong>WhatsApp Delivery Failed</strong> (to *{latestFailure.phone_last4}):{' '}
                {latestFailure.error_message || 'Check School & API Setup or Twilio Sandbox join status.'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setDismissedFailureId(latestFailure.id);
                localStorage.setItem('edupulse_dismissed_wa_failure_id', String(latestFailure.id));
              }}
              title="Dismiss alert"
              className="text-[#72182E] hover:text-[#4F1020] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="ep-main flex-1 w-full min-w-0 p-3.5 pb-24 sm:p-4 sm:pb-24 lg:p-8 lg:pb-8 max-w-7xl mx-auto">
          <Outlet />
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#F4EDE0]/96 backdrop-blur border-t border-[#48554A]/20 px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid grid-cols-5 gap-1">
          {mobileQuickTabs.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1 px-1 rounded-lg text-[10px] font-semibold transition ${
                  isActive ? 'text-[#72182E] bg-[#72182E]/10 font-bold' : 'text-[#48554A] hover:text-[#1E2720]'
                }`
              }
            >
              <item.icon className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center justify-center py-1 px-1 rounded-lg text-[10px] font-semibold text-[#48554A] hover:text-[#1E2720] cursor-pointer"
          >
            <Menu className="w-4 h-4 mb-0.5" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
};
