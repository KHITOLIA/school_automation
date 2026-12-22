import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Building2, GraduationCap, Sparkles, UserCheck } from 'lucide-react';
import { saveAuth } from '../lib/api';

export const OnboardSchoolPage: React.FC = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [school, setSchool] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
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

  useEffect(() => {
    fetch(`/api/auth/onboard/${token}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Invalid onboarding link');
        setSchool(d.school);
        setForm((p) => ({ ...p, schoolName: d.school?.name || '' }));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/auth/onboard/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Onboarding failed');
      saveAuth(json.token, json.user);
      navigate('/');
    } catch (err: any) {
      setError(err?.message || 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading school onboarding...</div>;
  }

  if (error && !school) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-rose-600 p-6">{error}</div>;
  }

  if (school?.setup_completed) {
    return (
      <div className="min-h-screen bg-[#F7F8F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
          <GraduationCap className="w-10 h-10 text-emerald-700 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900">{school.name} is Already Set Up</h1>
          <p className="text-xs text-slate-500">This school has already created its Admin account.</p>
          <Link
            to={`/s/${school.slug}/login`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold"
          >
            Go to School Sign In <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8F5] py-10 px-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-7 lg:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              <Sparkles className="w-3 h-3" /> School Onboarding Wizard
            </div>
            <h1 className="text-xl font-bold text-slate-900">Set Up {school?.name}</h1>
          </div>
        </div>

        {error && <div className="p-3 rounded-lg bg-rose-50 text-xs font-medium text-rose-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <UserCheck className="w-4 h-4 text-emerald-700" />
              1. School Principal / Admin Login
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Admin Full Name *"
                value={form.adminName}
                onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Admin Login Email *"
                value={form.adminEmail}
                onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars) *"
                value={form.adminPassword}
                onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                placeholder="Admission Alert WhatsApp (+91...)"
                value={form.adminPhone}
                onChange={(e) => setForm({ ...form, adminPhone: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Building2 className="w-4 h-4 text-emerald-700" />
              2. School Profile
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="School Name *"
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                placeholder="Board / Tagline (e.g. CBSE K-12)"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="School Helpline Phone *"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="School Address *"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                placeholder="Academic Session (2026-27)"
                value={form.academicSession}
                onChange={(e) => setForm({ ...form, academicSession: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <input
                placeholder="Fee UPI ID (Optional)"
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? 'Setting Up School...' : 'Launch School Workspace'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
