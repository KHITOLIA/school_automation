import React, { useEffect, useState } from 'react';
import { Check, Copy, Plus, Save, Settings as SettingsIcon, Shield, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const [tab, setTab] = useState<'school' | 'whatsapp' | 'staff'>('school');
  const [settings, setSettings] = useState<any>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [staff, setStaff] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'teacher', subjects: '' });

  const load = async () => {
    const [sRes, uRes] = await Promise.all([
      api.get('/api/settings'),
      api.get('/api/auth/users').catch(() => ({ users: [] })),
    ]);
    setSettings(sRes.settings);
    setWebhookUrl(sRes.webhookUrl || '');
    setStaff(uRes.users || []);
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/api/settings', settings);
      notify('Settings saved! WhatsApp bot & automated reminders updated immediately.');
    } finally {
      setSaving(false);
    }
  };

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/auth/users', newUser);
    setNewUser({ name: '', email: '', password: '', role: 'teacher', subjects: '' });
    notify('Staff member account created.');
    load();
  };

  if (!settings) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading settings...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">White-Label School Knowledge Base & WhatsApp API Setup</h1>
          <p className="text-xs text-slate-500">
            Customize school fees, bus routes, facilities, and connect your live Meta WhatsApp Cloud API or Twilio credentials.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            onClick={() => setTab('school')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'school' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            School Knowledge Base
          </button>
          <button
            onClick={() => setTab('whatsapp')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'whatsapp' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            WhatsApp & Automation
          </button>
          <button
            onClick={() => setTab('staff')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'staff' ? 'bg-slate-900 text-white' : 'text-slate-600'
            }`}
          >
            Staff Accounts
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {tab === 'school' && (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <SettingsIcon className="w-4 h-4 text-emerald-700" />
              School Profile & Admissions Contact
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">School Name</label>
                <input
                  value={settings.school_name || ''}
                  onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tagline</label>
                <input
                  value={settings.tagline || ''}
                  onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Session</label>
                <input
                  value={settings.academic_session || ''}
                  onChange={(e) => setSettings({ ...settings, academic_session: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Helpline Phone</label>
                <input
                  value={settings.phone || ''}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Dept WhatsApp (Receives Lead Alerts)</label>
                <input
                  value={settings.admission_officer_phone || ''}
                  onChange={(e) => setSettings({ ...settings, admission_officer_phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Fee Collection UPI ID</label>
                <input
                  value={settings.upi_id || ''}
                  onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">School Address</label>
                <input
                  value={settings.address || ''}
                  onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">School Timings</label>
                <input
                  value={settings.school_timings || ''}
                  onChange={(e) => setSettings({ ...settings, school_timings: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Fee Structure Editor */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">Class-Wise Fee Structure (Auto-replied on WhatsApp)</div>
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    fee_structure_json: [
                      ...(settings.fee_structure_json || []),
                      { classGroup: 'New Wing', admissionFee: 15000, tuitionQuarterly: 12000, transportMonthly: 1800, annualCharges: 6000 },
                    ],
                  })
                }
                className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Slab
              </button>
            </div>
            <div className="space-y-2">
              {(settings.fee_structure_json || []).map((row: any, idx: number) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    value={row.classGroup}
                    onChange={(e) => {
                      const next = [...settings.fee_structure_json];
                      next[idx].classGroup = e.target.value;
                      setSettings({ ...settings, fee_structure_json: next });
                    }}
                    className="col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    placeholder="Class Group"
                  />
                  <input
                    type="number"
                    value={row.tuitionQuarterly}
                    onChange={(e) => {
                      const next = [...settings.fee_structure_json];
                      next[idx].tuitionQuarterly = Number(e.target.value);
                      setSettings({ ...settings, fee_structure_json: next });
                    }}
                    className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    placeholder="Tuition/Qtr"
                  />
                  <input
                    type="number"
                    value={row.admissionFee}
                    onChange={(e) => {
                      const next = [...settings.fee_structure_json];
                      next[idx].admissionFee = Number(e.target.value);
                      setSettings({ ...settings, fee_structure_json: next });
                    }}
                    className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    placeholder="Admission"
                  />
                  <input
                    type="number"
                    value={row.annualCharges}
                    onChange={(e) => {
                      const next = [...settings.fee_structure_json];
                      next[idx].annualCharges = Number(e.target.value);
                      setSettings({ ...settings, fee_structure_json: next });
                    }}
                    className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    placeholder="Annual"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        fee_structure_json: settings.fee_structure_json.filter((_: any, i: number) => i !== idx),
                      })
                    }
                    className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Bus Routes Editor */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">School Bus & Transport Routes</div>
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    transport_routes_json: [
                      ...(settings.transport_routes_json || []),
                      { routeName: 'Route R4', stops: 'Stop A → Stop B → School', monthlyFee: 1800, busFeatures: 'AC, GPS, CCTV' },
                    ],
                  })
                }
                className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Route
              </button>
            </div>
            {(settings.transport_routes_json || []).map((r: any, idx: number) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={r.routeName}
                  onChange={(e) => {
                    const next = [...settings.transport_routes_json];
                    next[idx].routeName = e.target.value;
                    setSettings({ ...settings, transport_routes_json: next });
                  }}
                  className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={r.stops}
                  onChange={(e) => {
                    const next = [...settings.transport_routes_json];
                    next[idx].stops = e.target.value;
                    setSettings({ ...settings, transport_routes_json: next });
                  }}
                  className="col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  value={r.monthlyFee}
                  onChange={(e) => {
                    const next = [...settings.transport_routes_json];
                    next[idx].monthlyFee = Number(e.target.value);
                    setSettings({ ...settings, transport_routes_json: next });
                  }}
                  className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      transport_routes_json: settings.transport_routes_json.filter((_: any, i: number) => i !== idx),
                    })
                  }
                  className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save School Knowledge Base'}
          </button>
        </form>
      )}

      {tab === 'whatsapp' && (
        <form onSubmit={handleSave} className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Shield className="w-4 h-4 text-emerald-700" />
              WhatsApp Provider Credentials & Scheduler
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Active Delivery Mode</label>
              <select
                value={settings.whatsapp_provider || 'simulator'}
                onChange={(e) => setSettings({ ...settings, whatsapp_provider: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                <option value="simulator">Built-In Simulator (Works Instantly with Zero API Keys)</option>
                <option value="meta">Meta WhatsApp Cloud API (Official Production)</option>
                <option value="twilio">Twilio WhatsApp Business API</option>
              </select>
            </div>

            {settings.whatsapp_provider === 'meta' && (
              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Meta Phone Number ID</label>
                  <input
                    value={settings.whatsapp_phone_number_id || ''}
                    onChange={(e) => setSettings({ ...settings, whatsapp_phone_number_id: e.target.value })}
                    placeholder="e.g. 512345678901234"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Permanent Access Token</label>
                  <input
                    type="password"
                    value={settings.whatsapp_access_token || ''}
                    onChange={(e) => setSettings({ ...settings, whatsapp_access_token: e.target.value })}
                    placeholder="EAAG..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Webhook Verify Token</label>
                  <input
                    value={settings.whatsapp_verify_token || ''}
                    onChange={(e) => setSettings({ ...settings, whatsapp_verify_token: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>
              </div>
            )}

            {settings.whatsapp_provider === 'twilio' && (
              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  value={settings.twilio_account_sid || ''}
                  onChange={(e) => setSettings({ ...settings, twilio_account_sid: e.target.value })}
                  placeholder="Twilio Account SID (AC...)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                />
                <input
                  type="password"
                  value={settings.twilio_auth_token || ''}
                  onChange={(e) => setSettings({ ...settings, twilio_auth_token: e.target.value })}
                  placeholder="Twilio Auth Token"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                />
                <input
                  value={settings.twilio_whatsapp_number || ''}
                  onChange={(e) => setSettings({ ...settings, twilio_whatsapp_number: e.target.value })}
                  placeholder="Twilio Sender (e.g. +14155238886)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                />
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Fee Reminder Days Before Due</label>
                <input
                  type="number"
                  value={settings.auto_fee_reminder_days_before ?? 3}
                  onChange={(e) => setSettings({ ...settings, auto_fee_reminder_days_before: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Overdue Fee Reminder Interval (Days)</label>
                <input
                  type="number"
                  value={settings.auto_fee_overdue_interval_days ?? 5}
                  onChange={(e) => setSettings({ ...settings, auto_fee_overdue_interval_days: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Optional Gemini API Key (For Freeform AI Q&A Fallback)
              </label>
              <input
                type="password"
                value={settings.gemini_api_key || ''}
                onChange={(e) => setSettings({ ...settings, gemini_api_key: e.target.value })}
                placeholder="AIza... (Optional — built-in NLP handles all school queries without it)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(settings.scheduler_enabled)}
                onChange={(e) => setSettings({ ...settings, scheduler_enabled: e.target.checked })}
              />
              Enable 24×7 Cron Scheduler (Exam reminders, Fee reminders & Scheduled notices)
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" /> Save Integration Settings
            </button>
          </div>

          {/* Webhook & Meta Setup Steps */}
          <div className="lg:col-span-5 bg-slate-950 text-slate-100 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Your Live WhatsApp Webhook Endpoint</h3>
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2.5">
              <code className="text-[11px] text-emerald-300 break-all flex-1">{webhookUrl}</code>
              <button
                type="button"
                onClick={copyWebhook}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
              <div className="font-bold text-emerald-300">How to connect a School's Real WhatsApp Number:</div>
              <p>1. Open Meta for Developers → Create App → Add <strong>WhatsApp</strong> product.</p>
              <p>2. Copy <strong>Phone Number ID</strong> and generate a <strong>System User Permanent Token</strong>.</p>
              <p>3. Under <strong>Configuration → Webhook</strong>, paste the Webhook URL above and Verify Token: <code className="text-amber-300">{settings.whatsapp_verify_token}</code>.</p>
              <p>4. Subscribe to the <strong>messages</strong> webhook field and switch Delivery Mode to <strong>Meta WhatsApp Cloud API</strong>.</p>
            </div>
          </div>
        </form>
      )}

      {tab === 'staff' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddStaff} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Users className="w-4 h-4 text-emerald-700" />
              Add Staff / Teacher Account
            </div>
            <input
              required
              placeholder="Full Name"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="teacher">Teacher</option>
              <option value="admission">Admission Desk</option>
              <option value="accounts">Accounts / Fees</option>
              <option value="admin">Principal / Admin</option>
            </select>
            <input
              placeholder="Subjects / Department"
              value={newUser.subjects}
              onChange={(e) => setNewUser({ ...newUser, subjects: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              Create Staff Account
            </button>
          </form>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department / Subjects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-bold text-slate-900">{u.name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{u.subjects || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
