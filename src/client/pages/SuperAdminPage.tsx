import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageSquareText,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { api, setActiveSchool } from '../lib/api';

export const SuperAdminPage: React.FC = () => {
  const navigate = useNavigate();
  const [schools, setSchools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({ name: '', slug: '', plan: 'standard', notes: '' });
  const [createdBanner, setCreatedBanner] = useState<any>(null);

  const load = async () => {
    try {
      const res = await api.get('/api/super-admin/schools');
      setSchools(res.schools || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/api/super-admin/schools', form);
    setCreatedBanner(res.school);
    setForm({ name: '', slug: '', plan: 'standard', notes: '' });
    setShowCreate(false);
    notify(`Client school "${res.school.name}" created with its own Setup Link & Webhook!`);
    load();
  };

  const handleEnterWorkspace = (s: any) => {
    setActiveSchool({ id: s.id, name: s.school_name || s.name, slug: s.slug });
    navigate('/');
  };

  const handleToggleActive = async (s: any) => {
    await api.patch(`/api/super-admin/schools/${s.id}`, { is_active: !s.is_active });
    load();
  };

  const handleDelete = async (s: any) => {
    if (!window.confirm(`Delete "${s.name}" and ALL its students/data permanently?`)) return;
    await api.delete(`/api/super-admin/schools/${s.id}`);
    notify(`Deleted school "${s.name}".`);
    load();
  };

  const totalStudents = schools.reduce((a, b) => a + Number(b.student_count || 0), 0);
  const totalMessages = schools.reduce((a, b) => a + Number(b.messages_sent || 0), 0);

  return (
    <div className="space-y-6">
      <div className="ep-hero rounded-2xl bg-gradient-to-br from-[#F6EFE3] to-[#EDE2CF] text-[#1E2720] border border-[#48554A]/20 p-6 lg:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shadow-sm">
        <div>
          <div className="inline-flex items-center text-[11px] font-bold uppercase tracking-wider text-[#FAF5EB] bg-[#72182E] px-2.5 py-1 rounded-full">
            Super Admin Control Center · Multi-Tenant SaaS
          </div>
          <h1 className="text-2xl font-bold mt-2 text-[#1E2720]">Manage Unlimited Client Schools</h1>
          <p className="text-xs text-[#4F5B51] mt-1">
            Create a school client, share its unique Setup Link, and manage each school's isolated workspace &amp; WhatsApp webhook from one Render deployment.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="ep-keep-status inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#72182E] hover:bg-[#5D1225] text-[#FAF5EB] text-xs font-bold cursor-pointer shrink-0 shadow-xs"
        >
          <Plus className="w-4 h-4" /> Add New School Client
        </button>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {createdBanner && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-5 space-y-3">
          <div className="text-sm font-bold text-emerald-950">
            🎉 Ready to Share with "{createdBanner.name}"!
          </div>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white rounded-xl p-3 border border-emerald-200">
              <div className="font-semibold text-slate-600 mb-1">1. School Fresh Onboarding Link (Send to Principal/Owner):</div>
              <div className="flex items-center gap-2">
                <code className="text-[11px] text-emerald-800 break-all flex-1">{createdBanner.onboardUrl}</code>
                <button
                  onClick={() => copyText('new_onboard', createdBanner.onboardUrl)}
                  className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  {copiedId === 'new_onboard' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-emerald-200">
              <div className="font-semibold text-slate-600 mb-1">2. Dedicated WhatsApp Webhook URL (Twilio/Meta):</div>
              <div className="flex items-center gap-2">
                <code className="text-[11px] text-sky-800 break-all flex-1">{createdBanner.webhookUrl}</code>
                <button
                  onClick={() => copyText('new_wh', createdBanner.webhookUrl)}
                  className="p-1.5 rounded bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  {copiedId === 'new_wh' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Platform KPIs */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#72182E]/12 text-[#72182E] flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{schools.length}</div>
            <div className="text-xs font-medium text-slate-500">Client Schools Onboarded</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#58665A]/15 text-[#424E44] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{totalStudents}</div>
            <div className="text-xs font-medium text-slate-500">Total Students Across Schools</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#72182E]/12 text-[#72182E] flex items-center justify-center">
            <MessageSquareText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-bold text-slate-900">{totalMessages}</div>
            <div className="text-xs font-medium text-slate-500">Total WhatsApp Alerts Sent</div>
          </div>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateSchool} className="bg-white rounded-2xl border border-slate-200 p-5 grid sm:grid-cols-4 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Client School Name *</label>
            <input
              required
              placeholder="e.g. Green Valley Public School"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">School Code / Slug (Auto if blank)</label>
            <input
              placeholder="e.g. green-valley"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">SaaS Pricing Plan *</label>
            <select
              value={form.plan}
              onChange={(e) => setForm({ ...form, plan: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="standard">Standard (₹25k Setup)</option>
              <option value="pro">Pro (₹50k Setup)</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Client Deal Notes / Amount (Optional)</label>
            <input
              placeholder="e.g. ₹35,000 Annual — Contact: Principal Mehra"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button type="submit" className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold py-2.5 cursor-pointer">
            Create &amp; Generate Setup Link
          </button>
        </form>
      )}

      {/* Schools List */}
      <div className="space-y-3">
        {loading ? (
          <div className="py-12 text-center text-sm font-medium text-[#FAF5EB]">Loading client schools...</div>
        ) : schools.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-800">No client schools created yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Click <strong>"Add New School Client"</strong> above to generate a fresh Setup Link for your first school!
            </p>
          </div>
        ) : (
          schools.map((s) => (
            <div key={s.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">{s.school_name || s.name}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                      {s.slug}
                    </span>
                    <span
                      className={`ep-keep-status px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        s.setup_completed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.setup_completed ? 'Onboarded' : 'Pending Setup'}
                    </span>
                    {!s.is_active && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold uppercase">
                        Suspended
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {s.student_count} students · {s.staff_count} staff · {s.inquiry_count} leads · {s.messages_sent} WhatsApp sent · Mode: <strong>{s.whatsapp_provider || 'simulator'}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleEnterWorkspace(s)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Enter School Workspace <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleToggleActive(s)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {s.is_active ? <PauseCircle className="w-3.5 h-3.5 text-amber-600" /> : <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />}
                    {s.is_active ? 'Suspend' : 'Activate'}
                  </button>
                  <button
                    onClick={() => handleDelete(s)}
                    className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Delete School"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Per-School Shareable Links */}
              <div className="grid md:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-[11px]">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-600">
                      {s.setup_completed ? 'Staff Login URL' : 'First-Time Setup Link'}
                    </div>
                    <div className="truncate text-emerald-700 font-mono">
                      {s.setup_completed ? s.loginUrl : s.onboardUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => copyText(`url_${s.id}`, s.setup_completed ? s.loginUrl : s.onboardUrl)}
                      className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                      title="Copy Link"
                    >
                      {copiedId === `url_${s.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    </button>
                    {!s.setup_completed && (
                      <a
                        href={`/onboard/${s.setup_token}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100"
                        title="Open Onboarding Wizard"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {!s.setup_completed && (
                      <button
                        onClick={async () => {
                          await api.post(`/api/super-admin/schools/${s.id}/regenerate-setup-link`);
                          notify('Generated a fresh onboarding link.');
                          load();
                        }}
                        className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                        title="Regenerate Link"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-600">WhatsApp Webhook URL</div>
                    <div className="truncate text-sky-700 font-mono">{s.webhookUrl}</div>
                  </div>
                  <button
                    onClick={() => copyText(`wh_${s.id}`, s.webhookUrl)}
                    className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    {copiedId === `wh_${s.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-600">Public Admission Form</div>
                    <div className="truncate text-violet-700 font-mono">{s.admissionUrl}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => copyText(`adm_${s.id}`, s.admissionUrl)}
                      className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                    >
                      {copiedId === `adm_${s.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Link2 className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
