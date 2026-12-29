import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  FileText,
  UserCheck,
} from 'lucide-react';
import { api, DEFAULT_MOBILE_SERVER_URL, getApiBaseUrl, isNativeApp, saveAuth, setCustomServerUrl } from '../lib/api';
import { InstallAppButton } from '../components/InstallAppButton';
import { BrandLogo } from '../components/BrandLogo';
import { StatusNotice } from '../components/StatusNotice';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Sign-in state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Fresh onboarding state
  const [setup, setSetup] = useState({
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    adminPhone: '',
    schoolName: '',
    tagline: '',
    address: '',
    phone: '',
    academicSession: '2026-27',
    schoolTimings: '8:00 AM – 2:00 PM',
    upiId: '',
  });

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const nativeApp = isNativeApp();
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl() || DEFAULT_MOBILE_SERVER_URL);

  const checkSetupStatus = () => {
    setChecking(true);
    api
      .get<{ needsSetup: boolean }>('/api/auth/setup-status')
      .then((res) => setNeedsSetup(Boolean(res.needsSetup)))
      .catch(() => setNeedsSetup(false))
      .finally(() => setChecking(false));
  };

  useEffect(() => {
    checkSetupStatus();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/login', { email, password });
      saveAuth(res.token, res.user);
      navigate('/');
    } catch (err: any) {
      setError(err?.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/setup', setup);
      saveAuth(res.token, res.user);
      navigate('/');
    } catch (err: any) {
      setError(err?.message || 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ep-shell min-h-screen flex flex-col lg:flex-row">
      {/* Left Brand Anchor (Clean solid Sage, no promotional cards) */}
      <div className="lg:w-5/12 bg-[#465348] text-[#FAF5EB] border-r border-[#F4EDE0]/15 p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5">
            <BrandLogo size="lg" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#FAF5EB]">EduPulse</h1>
              <p className="text-xs text-[#CBD5C9]">School Operations &amp; Parent Messaging</p>
            </div>
          </div>

          <div className="mt-10 space-y-3 max-w-sm">
            <h2 className="text-2xl lg:text-3xl font-bold leading-snug text-[#FAF5EB] tracking-tight">
              {needsSetup ? 'Initial school setup' : 'School Staff Portal'}
            </h2>
            <p className="text-[#DCE5DA] text-xs lg:text-sm leading-relaxed">
              Manage classes (LKG–12), attendance, homework, exam results, fee invoices, and parent WhatsApp notifications from one place.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-5 border-t border-[#F4EDE0]/15 space-y-3">
          <div className="text-[11px] text-[#CBD5C9]">Academic Session 2026–27</div>
          <div className="flex flex-wrap gap-2.5 text-xs">
            {!needsSetup && (
              <Link
                to="/apply"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F5EFE3] hover:bg-[#EAE0CE] border border-[#D4CBB8] text-[#1E2720] font-semibold transition"
              >
                <FileText className="w-3.5 h-3.5 text-[#72182E]" />
                Parent Admission Form
              </Link>
            )}
            <InstallAppButton variant="dark" />
          </div>
        </div>
      </div>

      {/* Right Workspace Card */}
      <div className="lg:w-7/12 flex items-center justify-center p-6 lg:p-12">
        {checking ? (
          <div className="text-sm font-medium text-[#FAF5EB]">Checking workspace...</div>
        ) : needsSetup ? (
          <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 p-7 lg:p-8">
            <h3 className="text-xl font-bold text-slate-900">Create School &amp; Admin Account</h3>
            <p className="text-xs text-slate-500 mt-1">
              Classes LKG–12 are provisioned automatically.
            </p>

            {error && <StatusNotice variant="error" className="mt-4">{error}</StatusNotice>}

            <form onSubmit={handleSetup} className="mt-5 space-y-5">
              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  1. Primary School Admin (Principal / Owner)
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admin Full Name *</label>
                    <input
                      required
                      placeholder="e.g. Rajesh Sharma"
                      value={setup.adminName}
                      onChange={(e) => setSetup({ ...setup, adminName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admin Login Email *</label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. principal@school.in"
                      value={setup.adminEmail}
                      onChange={(e) => setSetup({ ...setup, adminEmail: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admin Password * (min 6 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Enter login password"
                      value={setup.adminPassword}
                      onChange={(e) => setSetup({ ...setup, adminPassword: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Admission Alert WhatsApp</label>
                    <input
                      placeholder="e.g. +919876543210"
                      value={setup.adminPhone}
                      onChange={(e) => setSetup({ ...setup, adminPhone: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  2. School Identity (Shown on WhatsApp & Report Cards)
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">School Name *</label>
                    <input
                      required
                      placeholder="e.g. Sunrise Public School"
                      value={setup.schoolName}
                      onChange={(e) => setSetup({ ...setup, schoolName: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Board / School Tagline</label>
                    <input
                      placeholder="e.g. CBSE K-12 · Excellence in Education"
                      value={setup.tagline}
                      onChange={(e) => setSetup({ ...setup, tagline: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">School Helpline Phone *</label>
                    <input
                      required
                      placeholder="e.g. +919876543210"
                      value={setup.phone}
                      onChange={(e) => setSetup({ ...setup, phone: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">School Full Address *</label>
                    <input
                      required
                      placeholder="e.g. Sector 12, Noida, UP"
                      value={setup.address}
                      onChange={(e) => setSetup({ ...setup, address: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Academic Session</label>
                    <input
                      placeholder="e.g. 2026-27"
                      value={setup.academicSession}
                      onChange={(e) => setSetup({ ...setup, academicSession: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fee Collection UPI ID (Optional)</label>
                    <input
                      placeholder="e.g. school@icici"
                      value={setup.upiId}
                      onChange={(e) => setSetup({ ...setup, upiId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Creating workspace...' : 'Create Admin & Continue'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : (
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-7 lg:p-8">
            <h3 className="text-xl font-bold text-slate-900">Sign In</h3>
            <p className="text-xs text-slate-500 mt-1">Enter your school email and password.</p>

            {error && <StatusNotice variant="error" className="mt-4">{error}</StatusNotice>}

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Staff Email</label>
                <input
                  type="email"
                  required
                  placeholder="name@yourschool.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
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
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In to Dashboard'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {nativeApp && (
              <div className="mt-5 pt-4 border-t border-slate-100 text-xs">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="truncate">Server: {getApiBaseUrl() || DEFAULT_MOBILE_SERVER_URL}</span>
                  <button
                    type="button"
                    onClick={() => setShowServerConfig(!showServerConfig)}
                    className="text-emerald-700 font-semibold ml-2 shrink-0 cursor-pointer"
                  >
                    {showServerConfig ? 'Close' : 'Change'}
                  </button>
                </div>
                {showServerConfig && (
                  <div className="mt-2 flex gap-2">
                    <input
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="https://your-school-server.up.railway.app"
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCustomServerUrl(serverUrlInput);
                        setShowServerConfig(false);
                        setError('');
                        checkSetupStatus();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
