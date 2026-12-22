import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, FileText, GraduationCap, MessageSquareText, ShieldCheck } from 'lucide-react';
import { api, saveAuth } from '../lib/api';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@schoolpulse.in');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const performLogin = async (loginEmail: string, loginPass: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/login', { email: loginEmail, password: loginPass });
      saveAuth(res.token, res.user);
      navigate('/');
    } catch (err: any) {
      setError(err?.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(email, password);
  };

  return (
    <div className="min-h-screen bg-[#F7F8F5] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 bg-slate-950 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
            <MessageSquareText className="w-4 h-4" />
            Complete School WhatsApp Automation System
          </div>

          <div className="mt-8 flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center shadow-lg">
              <GraduationCap className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">EduPulse AI</h1>
              <p className="text-xs text-slate-400">White-Label Private School Automation Suite</p>
            </div>
          </div>

          <h2 className="mt-8 text-3xl lg:text-4xl font-bold leading-tight text-white">
            Automate every admission inquiry & parent communication on WhatsApp.
          </h2>
          <p className="mt-4 text-slate-300 text-sm leading-relaxed max-w-xl">
            From instant auto-replies for fees, transport, and facilities to automated daily homework, exam date & syllabus reminders, worksheets, notices, marks cards, and fee reminders.
          </p>

          <div className="mt-8 grid sm:grid-cols-2 gap-3 text-xs">
            {[
              '24×7 Admission Inquiry Bot & Form Dispatch',
              'Instant Daily Homework & Worksheet Sharing',
              'Automated Exam Date & Syllabus Reminders',
              'Daily Diary, Notices, Holidays & PTM Alerts',
              'Personalized Subject-Wise Marks & Report Cards',
              'Automated Fee Due & Overdue Reminders + Receipts',
            ].map((feat) => (
              <div key={feat} className="flex items-start gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-slate-200">{feat}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-800 flex flex-wrap gap-3 text-xs">
          <Link
            to="/apply"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-emerald-500 transition"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400" />
            Preview Public Admission Form
          </Link>
          <Link
            to="/report-card/rc_aarav_ut1"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:border-emerald-500 transition"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Preview Sample Report Card
          </Link>
        </div>
      </div>

      {/* Right Login Card */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 shadow-sm p-7 lg:p-8">
          <h3 className="text-xl font-bold text-slate-900">Staff & Admin Sign In</h3>
          <p className="text-xs text-slate-500 mt-1">Sign in to manage school automations, teachers, and WhatsApp bot.</p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Staff Email</label>
              <input
                type="email"
                required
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

          <div className="mt-6 pt-5 border-t border-slate-200">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              1-Click Demo Role Access
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => performLogin('admin@schoolpulse.in', 'admin123')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left transition cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-800">Principal</div>
                <div className="text-[10px] text-slate-500 truncate">Full Admin</div>
              </button>
              <button
                type="button"
                onClick={() => performLogin('teacher@schoolpulse.in', 'teacher123')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left transition cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-800">Teacher</div>
                <div className="text-[10px] text-slate-500 truncate">HW & Marks</div>
              </button>
              <button
                type="button"
                onClick={() => performLogin('admissions@schoolpulse.in', 'admission123')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-left transition cursor-pointer"
              >
                <div className="text-xs font-bold text-slate-800">Admission</div>
                <div className="text-[10px] text-slate-500 truncate">Leads & Desk</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
