import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  CalendarClock,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Smartphone,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { clearAuth, getStoredUser, api, isNativeApp } from '../lib/api';

type UserRole = 'admin' | 'teacher' | 'admission' | 'accounts';

const navGroups: Array<{
  label: string;
  items: Array<{ to: string; label: string; icon: any; end?: boolean; roles: UserRole[] }>;
}> = [
  {
    label: 'Command Center',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true, roles: ['admin', 'teacher', 'admission', 'accounts'] },
      { to: '/whatsapp', label: 'WhatsApp Bot & Inbox', icon: MessageSquareText, roles: ['admin', 'admission'] },
      { to: '/admissions', label: 'Admission Leads', icon: UserPlus, roles: ['admin', 'admission'] },
    ],
  },
  {
    label: 'School Automation',
    items: [
      { to: '/students', label: 'Students & Parents', icon: Users, roles: ['admin', 'teacher', 'admission', 'accounts'] },
      { to: '/homework', label: 'Daily Homework', icon: BookOpen, roles: ['admin', 'teacher'] },
      { to: '/exams', label: 'Exams & Worksheets', icon: CalendarClock, roles: ['admin', 'teacher'] },
      { to: '/notices', label: 'Diary, Notices & PTM', icon: Bell, roles: ['admin', 'teacher'] },
      { to: '/results', label: 'Results & Marks', icon: Award, roles: ['admin', 'teacher'] },
      { to: '/fees', label: 'Fees & Reminders', icon: CreditCard, roles: ['admin', 'accounts'] },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/logs', label: 'Automation Logs', icon: Activity, roles: ['admin', 'accounts'] },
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
  const [hideFailureAlert, setHideFailureAlert] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    api
      .get('/api/whatsapp/status')
      .then((res) => setWaStatus(res))
      .catch(() => {});

    const standalone =
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      Boolean((window.navigator as any).standalone) ||
      isNativeApp();
    setIsStandalone(standalone);

    const onBeforeInstall = (e: any) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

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
    <div className="flex flex-col h-full bg-slate-950 text-slate-200 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm text-white tracking-tight">EduPulse AI</div>
            <div className="text-[11px] text-emerald-400 font-medium">WhatsApp School Suite</div>
          </div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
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
              <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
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
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                          : 'text-slate-400 hover:text-white hover:bg-slate-900'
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

      <div className="p-4 border-t border-slate-800/80 bg-slate-900/60">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user?.name || 'Staff User'}</div>
            <div className="text-[11px] text-slate-400 capitalize">{user?.role || 'admin'}</div>
          </div>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full max-w-full flex bg-[#F7F8F5] overflow-x-clip">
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
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col w-full min-w-0">
        <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur border-b border-slate-200/80 pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:px-8 min-h-14 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-95 transition cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex sm:hidden items-center gap-1.5 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  waStatus?.configured && waStatus?.provider !== 'simulator' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span className="text-sm font-bold text-slate-900 truncate">EduPulse</span>
            </div>
            {waStatus?.configured && waStatus?.provider !== 'simulator' ? (
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-600 bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-full">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live WhatsApp Active ({waStatus.provider.toUpperCase()})</span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>
                  {waStatus?.provider && waStatus.provider !== 'simulator'
                    ? `${waStatus.provider.toUpperCase()} Incomplete — Check Settings`
                    : 'WhatsApp Simulator Mode (Connect API in Settings)'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isStandalone && installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Install</span>
              </button>
            )}
            {(user?.role === 'admin' || user?.role === 'accounts') && (
              <button
                onClick={handleRunAutomations}
                disabled={runningAuto}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{runningAuto ? 'Running Checks...' : 'Run Auto-Reminders Now'}</span>
                <span className="sm:hidden">{runningAuto ? 'Running...' : 'Auto-Run'}</span>
              </button>
            )}
          </div>
        </header>

        {toast && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-xl bg-emerald-900 text-emerald-50 text-xs font-medium flex items-center justify-between shadow-sm">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-emerald-300 hover:text-white ml-4">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!hideFailureAlert && waStatus?.recentFailures && waStatus.recentFailures.length > 0 && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium flex items-center justify-between gap-3">
            <span>
              ⚠️ <strong>Recent WhatsApp Delivery Failed</strong> (to *{waStatus.recentFailures[0].phone_last4}):{' '}
              {waStatus.recentFailures[0].error_message || 'Check School & API Setup / Twilio Sandbox join status.'}
            </span>
            <button onClick={() => setHideFailureAlert(true)} className="text-rose-500 hover:text-rose-800 shrink-0 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 w-full min-w-0 p-3.5 pb-24 sm:p-4 sm:pb-24 lg:p-8 lg:pb-8 max-w-7xl mx-auto">
          <Outlet />
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 px-1.5 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid grid-cols-5 gap-1">
          {mobileQuickTabs.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1 px-1 rounded-lg text-[10px] font-semibold transition ${
                  isActive ? 'text-emerald-700 bg-emerald-50' : 'text-slate-500 hover:text-slate-900'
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
            className="flex flex-col items-center justify-center py-1 px-1 rounded-lg text-[10px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <Menu className="w-4 h-4 mb-0.5" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
};
