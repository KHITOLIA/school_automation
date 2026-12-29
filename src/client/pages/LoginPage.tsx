import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { api, saveAuth } from '../lib/api';
import { InstallAppButton } from '../components/InstallAppButton';
import { BrandLogo } from '../components/BrandLogo';
import { StatusNotice } from '../components/StatusNotice';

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
    <div className="ep-shell min-h-screen flex flex-col lg:flex-row">
      <div className="lg:w-5/12 bg-[#465348] text-[#FAF5EB] border-r border-[#F4EDE0]/15 p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5">
            <BrandLogo size="lg" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#FAF5EB]">EduPulse</h1>
              <p className="text-xs text-[#CBD5C9]">
                {schoolInfo ? `${schoolInfo.name} Portal` : 'School Operations Platform'}
              </p>
            </div>
          </div>

          <div className="mt-10 space-y-3 max-w-sm">
            <h2 className="text-2xl lg:text-3xl font-bold leading-snug text-[#FAF5EB] tracking-tight">
              {needsSuperAdminSetup
                ? 'Initial Platform Setup'
                : schoolInfo
                  ? schoolInfo.name
                  : 'School Workspace Sign In'}
            </h2>
            <p className="text-[#DCE5DA] text-xs lg:text-sm leading-relaxed">
              Manage classes (LKG–12), attendance, homework, exam results, fee invoices, and parent WhatsApp updates across client schools.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-5 border-t border-[#F4EDE0]/15 space-y-3">
          <div className="text-[11px] text-[#CBD5C9]">Academic Session 2026–27</div>
          <div className="flex flex-wrap gap-2.5 text-xs">
            <InstallAppButton variant="dark" />
          </div>
        </div>
      </div>

      <div className="lg:w-7/12 flex items-center justify-center p-6 lg:p-12">
        {checking ? (
          <div className="text-sm font-medium text-[#FAF5EB]">Checking platform status...</div>
        ) : needsSuperAdminSetup ? (
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-7 lg:p-8">
            <h3 className="text-xl font-bold text-slate-900">Create Super Admin Login</h3>
            <p className="text-xs text-slate-500 mt-1">
              Manage client schools and issue onboarding links from one console.
            </p>

            {error && <StatusNotice variant="error" className="mt-4">{error}</StatusNotice>}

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
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-7 lg:p-8">
            <h3 className="text-xl font-bold text-slate-900">
              {schoolInfo ? `${schoolInfo.name} Sign In` : 'Sign In'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {schoolInfo
                ? 'Sign in with your school email and password.'
                : 'Super Admins leave School Code blank.'}
            </p>

            {error && <StatusNotice variant="error" className="mt-4">{error}</StatusNotice>}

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
