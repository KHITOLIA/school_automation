import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { clearAuth, getActiveSchool, getStoredUser, setActiveSchool, api } from '../lib/api';
import { InstallAppButton } from '../components/InstallAppButton';
import { BrandLogo } from '../components/BrandLogo';

type StaffRole = 'admin' | 'teacher' | 'admission' | 'accounts';

const navGroups: Array<{
  label: string;
  items: Array<{ to: string; label: string; icon: any; end?: boolean; roles: StaffRole[] }>;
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
  const activeSchool = getActiveSchool();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const isSuperAdmin = user?.role === 'super_admin';
  const hasSchoolContext = !isSuperAdmin || Boolean(activeSchool?.id);
  const effectiveRole: StaffRole = isSuperAdmin ? 'admin' : (user?.role as StaffRole) || 'admin';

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
    <div className="flex flex-col h-full bg-gradient-to-b from-[#58665A] to-[#48554A] text-[#F4EDE0] border-r border-[#F4EDE0]/20">
      <div className="px-5 py-5 border-b border-[#F4EDE0]/20 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div>
            <div className="font-bold text-sm text-[#FAF5EB] tracking-tight">EduPulse AI</div>
            <div className="text-[11px] text-[#DCE5DA] font-medium">
              {isSuperAdmin ? 'Super Admin SaaS' : user?.schoolName || 'School Suite'}
            </div>
          </div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden text-[#E3EAE0] hover:text-white cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {isSuperAdmin && (
          <div>
            <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#CBD5C9]">
              Platform Owner
            </div>
            <NavLink
              to="/super-admin"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold transition ${
                  isActive
                    ? 'bg-[#72182E] text-[#FAF5EB] border border-[#8E2640] shadow-xs'
                    : 'text-[#F0E9DC] hover:text-[#FAF5EB] hover:bg-[#FAF5EB]/10'
                }`
              }
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>All Client Schools</span>
            </NavLink>
          </div>
        )}

        {hasSchoolContext &&
          navGroups
            .map((group) => ({
              ...group,
              items: group.items.filter((item) => item.roles.includes(effectiveRole)),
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
            <div className="text-[11px] text-[#D1D8CE] capitalize">
              {user?.role?.replace('_', ' ') || 'admin'}
            </div>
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
    <div className="ep-shell min-h-screen flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-[#232B24]/70" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#5B695D]/95 backdrop-blur border-b border-[#F4EDE0]/20 text-[#FAF5EB] px-3 sm:px-4 lg:px-8 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden shrink-0 p-2 rounded-lg border border-[#F4EDE0]/30 bg-[#F4EDE0]/15 text-[#FAF5EB] hover:bg-[#F4EDE0]/25 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex sm:hidden items-center gap-1.5 min-w-0">
              <BrandLogo size="xs" />
              <span className="text-xs font-bold text-[#FAF5EB] whitespace-nowrap">EduPulse</span>
            </div>
            {isSuperAdmin && activeSchool ? (
              <div className="flex items-center gap-2 text-xs font-semibold bg-[#F4EDE0] border border-[#D9CFBE] px-3 py-1.5 rounded-full text-[#1E2720] min-w-0">
                <Building2 className="w-3.5 h-3.5 shrink-0 text-[#72182E]" />
                <span className="truncate">Viewing: {activeSchool.name}</span>
                <Link
                  to="/super-admin"
                  onClick={() => setActiveSchool(null)}
                  className="ml-1 underline text-[#72182E] hover:text-[#4F1020] shrink-0 font-bold"
                >
                  Exit
                </Link>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-[#1E2720] bg-[#F4EDE0] border border-[#D9CFBE] px-3 py-1.5 rounded-full">
                <span className="w-2 h-2 rounded-full bg-[#72182E] animate-pulse" />
                <span>24×7 WhatsApp Automation Active</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <InstallAppButton variant="header" />
            {hasSchoolContext && (effectiveRole === 'admin' || effectiveRole === 'accounts') && (
              <button
                onClick={handleRunAutomations}
                disabled={runningAuto}
                className="ep-keep-status inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{runningAuto ? 'Running Checks...' : 'Run Auto-Reminders Now'}</span>
                <span className="sm:hidden">{runningAuto ? 'Running...' : 'Auto-Run'}</span>
              </button>
            )}
          </div>
        </header>

        {toast && (
          <div className="mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-xl bg-[#5D1225] border border-[#F4EDE0]/25 text-[#FAF5EB] text-xs font-medium flex items-center justify-between shadow-sm">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-[#F4EDE0]/80 hover:text-white ml-4 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="ep-main flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
