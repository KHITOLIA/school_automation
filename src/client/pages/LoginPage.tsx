import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, GraduationCap, MessageSquareText, ShieldCheck, Sparkles } from 'lucide-react';
import { api, saveAuth } from '../lib/api';
import { InstallAppButton } from '../components/InstallAppButton';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { slug } = useParams();
  const [checking, setChecking] = useState(true);
  const [needsSuperAdminSetup, setNeedsSuperAdminSetup] = useState(false);
  const [schoolInfo, setSchoolInfo] = useState<{ name: string; slug: string } | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolSlug, setSchoolSlug] = useState(slug || '');

  const [superSetup, setSuperSetup] = useState({ name: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get<{ needsSuperAdminSetup: boolean }>('/api/auth/setup-status');
        setNeedsSuperAdminSetup(Boolean(res.needsSuperAdminSetup));
        if (slug) {
          setSchoolSlug(slug);
          const sRes = await api.get(`/api/auth/school-info/${slug}`).catch(() => null);
          if (sRes?.school) setSchoolInfo(sRes.school);
        }
      } finally {
        setChecking(false);
      }
    };
    load();
  }, [slug]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/login', {
        email,
        password,
        schoolSlug: schoolSlug.trim() || undefined,
      });
      saveAuth(res.token, res.user);
      if (res.user.role === 'super_admin') {
        navigate('/super-admin');
      } else {
        navigate('/');
      }
    } catch (err: any) {
      setError(err?.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSuperAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/super-admin-setup', superSetup);
      saveAuth(res.token, res.user);
      navigate('/super-admin');
    } catch (err: any) {
      setError(err?.message || 'Super Admin setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F5] flex flex-col lg:flex-row">
      <div className="lg:w-5/12 bg-slate-950 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
            <MessageSquareText className="w-4 h-4" />
            Multi-Tenant School WhatsApp SaaS
          </div>

          <div className="mt-7 flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 flex items-center justify-center shadow-lg">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">EduPulse AI</h1>
              <p className="text-xs text-slate-400">
                {schoolInfo ? `${schoolInfo.name} Portal` : 'Agency Super Admin & School Workspaces'}
              </p>
            </div>
          </div>

          <h2 className="mt-7 text-2xl lg:text-3xl font-bold leading-tight text-white">
            {needsSuperAdminSetup
              ? 'Create your Platform Super Admin account.'
              : 'One SaaS platform to onboard & automate unlimited schools.'}
          </h2>
          <p className="mt-3 text-slate-300 text-xs lg:text-sm leading-relaxed">
            Onboard unlimited private schools with isolated databases, dedicated setup links, and per-school Twilio/Meta WhatsApp numbers.
          </p>

          <div className="mt-7 space-y-2.5 text-xs">
            {[
              { title: 'Super Admin (You)', desc: 'Creates client schools, shares onboarding links, and monitors all workspaces.' },
              { title: 'School Admin', desc: 'Configures school fees, bus routes, WhatsApp API & staff logins.' },
              { title: 'Teachers / Admission / Accounts', desc: 'Role-scoped workspaces for homework, marks, leads & fee reminders.' },
              { title: 'Parents (Zero Login)', desc: 'Receive everything directly on WhatsApp + web admission/report links.' },
            ].map((role) => (
              <div key={role.title} className="flex items-start gap-2.5 bg-slate-900/90 border border-slate-800 rounded-xl p-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-white">{role.title}: </span>
                  <span className="text-slate-300">{role.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 pt-5 border-t border-slate-800 flex flex-wrap gap-3 text-xs">
          <InstallAppButton variant="dark" />
        </div>
      </div>

      <div className="lg:w-7/12 flex items-center justify-center p-6 lg:p-12">
        {checking ? (
          <div className="text-sm text-slate-500">Checking platform status...</div>
        ) : needsSuperAdminSetup ? (
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 shadow-sm p-7 lg:p-8">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
              <Sparkles className="w-3.5 h-3.5" /> Initial Platform Setup
            </div>
            <h3 className="text-xl font-bold text-slate-900 mt-2">Create Super Admin Login</h3>
            <p className="text-xs text-slate-500 mt-1">
              You will use this account to add client schools and generate their setup links.
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSuperAdminSetup} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Super Admin Full Name *</label>
                <input
                  required
                  placeholder="e.g. Tushar Khitolia"
                  value={superSetup.name}
                  onChange={(e) => setSuperSetup({ ...superSetup, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Super Admin Login Email *</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. owner@yourcompany.com"
                  value={superSetup.email}
                  onChange={(e) => setSuperSetup({ ...superSetup, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password * (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Create a strong password"
                  value={superSetup.password}
                  onChange={(e) => setSuperSetup({ ...superSetup, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Your Contact Phone (Optional)</label>
                <input
                  placeholder="e.g. +919876543210"
                  value={superSetup.phone}
                  onChange={(e) => setSuperSetup({ ...superSetup, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? 'Creating...' : 'Create Super Admin & Open Console'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 shadow-sm p-7 lg:p-8">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              <h3 className="text-xl font-bold text-slate-900">
                {schoolInfo ? `${schoolInfo.name} Sign In` : 'Super Admin & School Sign In'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {schoolInfo
                ? 'Enter your school staff email and password.'
                : 'Super Admins leave School Code blank. School staff can enter their School Code if needed.'}
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              {!slug && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    School Code / Slug (Leave blank for Super Admin)
                  </label>
                  <input
                    placeholder="e.g. green-valley (Optional)"
                    value={schoolSlug}
                    onChange={(e) => setSchoolSlug(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. principal@school.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
