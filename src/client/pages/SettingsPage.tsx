import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, KeyRound, Plus, Save, Send, Settings as SettingsIcon, Shield, Trash2, Users } from 'lucide-react';
import { api, clearAuth } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const [tab, setTab] = useState<'school' | 'whatsapp' | 'staff'>('school');
  const [settings, setSettings] = useState<any>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [staff, setStaff] = useState<any[]>([]);
  const [classesList, setClassesList] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'teacher',
    subjects: '',
    assignedClassIds: [] as number[],
  });
  const [editingTeacherId, setEditingTeacherId] = useState<number | null>(null);
  const [editingClassIds, setEditingClassIds] = useState<number[]>([]);
  const [savingClasses, setSavingClasses] = useState(false);
  const [testPhone, setTestPhone] = useState('+919876543210');
  const [testingWa, setTestingWa] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [resetText, setResetText] = useState('');

  const toggleClassSelection = (ids: number[], classId: number): number[] =>
    ids.includes(classId) ? ids.filter((id) => id !== classId) : [...ids, classId];

  const load = async () => {
    const [sRes, uRes, cRes] = await Promise.all([
      api.get('/api/settings'),
      api.get('/api/auth/users').catch(() => ({ users: [] })),
      api.get('/api/classes').catch(() => ({ classes: [] })),
    ]);
    setSettings(sRes.settings);
    setWebhookUrl(sRes.webhookUrl || '');
    setStaff(uRes.users || []);
    setClassesList(cRes.classes || []);
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.put('/api/settings', settings);
      notify('Settings saved! WhatsApp bot & automated reminders updated immediately.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save settings.');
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
    setError(null);
    try {
      await api.post('/api/auth/users', {
        ...newUser,
        assignedClassIds: newUser.role === 'teacher' ? newUser.assignedClassIds : [],
      });
      setNewUser({ name: '', email: '', password: '', role: 'teacher', subjects: '', assignedClassIds: [] });
      notify('Staff member account created.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not create staff account.');
    }
  };

  const handleSaveTeacherClasses = async (teacherId: number) => {
    setError(null);
    setSavingClasses(true);
    try {
      await api.put(`/api/auth/users/${teacherId}/classes`, { classIds: editingClassIds });
      setEditingTeacherId(null);
      notify('Assigned classes updated for teacher!');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not update teacher class assignments.');
    } finally {
      setSavingClasses(false);
    }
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

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
          ⚠️ {error}
        </div>
      )}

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
                  placeholder="e.g. Delhi Heritage Public School"
                  value={settings.school_name || ''}
                  onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tagline</label>
                <input
                  placeholder="e.g. CBSE K-12 · Excellence in Education"
                  value={settings.tagline || ''}
                  onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Academic Session</label>
                <input
                  placeholder="e.g. 2026-27"
                  value={settings.academic_session || ''}
                  onChange={(e) => setSettings({ ...settings, academic_session: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Helpline Phone</label>
                <input
                  placeholder="e.g. +919876543210"
                  value={settings.phone || ''}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Admission Dept WhatsApp (Receives Lead Alerts)</label>
                <input
                  placeholder="e.g. +919876543210"
                  value={settings.admission_officer_phone || ''}
                  onChange={(e) => setSettings({ ...settings, admission_officer_phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Fee Collection UPI ID</label>
                <input
                  placeholder="e.g. schoolfees@icici"
                  value={settings.upi_id || ''}
                  onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">School Address</label>
                <input
                  placeholder="e.g. Sector 18, Indirapuram, Ghaziabad - 201014"
                  value={settings.address || ''}
                  onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">School Timings</label>
                <input
                  placeholder="e.g. 8:00 AM – 2:00 PM (Mon–Sat)"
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
              {(settings.fee_structure_json || []).length > 0 && (
                <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold text-slate-500 px-0.5">
                  <span className="col-span-4">Class Group Name *</span>
                  <span className="col-span-2">Tuition / Qtr (₹)</span>
                  <span className="col-span-2">Admission (₹)</span>
                  <span className="col-span-3">Annual Charges (₹)</span>
                  <span className="col-span-1" />
                </div>
              )}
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
                    placeholder="e.g. Primary (1–5)"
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
                    placeholder="e.g. 12000"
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
                    placeholder="e.g. 15000"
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
                    placeholder="e.g. 6000"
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
            {(settings.transport_routes_json || []).length > 0 && (
              <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold text-slate-500 px-0.5">
                <span className="col-span-3">Route Name *</span>
                <span className="col-span-6">Bus Stops &amp; Path *</span>
                <span className="col-span-2">Monthly Fee (₹)</span>
                <span className="col-span-1" />
              </div>
            )}
            {(settings.transport_routes_json || []).map((r: any, idx: number) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  placeholder="e.g. Route R1"
                  value={r.routeName}
                  onChange={(e) => {
                    const next = [...settings.transport_routes_json];
                    next[idx].routeName = e.target.value;
                    setSettings({ ...settings, transport_routes_json: next });
                  }}
                  className="col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  placeholder="e.g. Vaishali → Indirapuram → School"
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
                  placeholder="e.g. 1800"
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

          {/* Facilities Editor */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">Campus Facilities (Auto-replied on WhatsApp)</div>
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    facilities_json: [
                      ...(settings.facilities_json || []),
                      { title: 'Smart Classrooms', description: 'Digital boards & CCTV enabled rooms' },
                    ],
                  })
                }
                className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Facility
              </button>
            </div>
            {(settings.facilities_json || []).length === 0 && (
              <p className="text-xs text-slate-400">No facilities added yet. Click "+ Add Facility" to configure.</p>
            )}
            {(settings.facilities_json || []).length > 0 && (
              <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold text-slate-500 px-0.5">
                <span className="col-span-4">Facility Title *</span>
                <span className="col-span-7">Facility Details (Sent in WhatsApp) *</span>
                <span className="col-span-1" />
              </div>
            )}
            {(settings.facilities_json || []).map((f: any, idx: number) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={f.title}
                  onChange={(e) => {
                    const next = [...settings.facilities_json];
                    next[idx].title = e.target.value;
                    setSettings({ ...settings, facilities_json: next });
                  }}
                  placeholder="e.g. Smart Classrooms"
                  className="col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  value={f.description}
                  onChange={(e) => {
                    const next = [...settings.facilities_json];
                    next[idx].description = e.target.value;
                    setSettings({ ...settings, facilities_json: next });
                  }}
                  placeholder="e.g. Interactive digital boards & CCTV rooms"
                  className="col-span-7 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      facilities_json: settings.facilities_json.filter((_: any, i: number) => i !== idx),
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

          {/* Factory Reset for Fresh Re-Testing */}
          <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Factory Reset (Clear All Data & Start From Scratch)
            </div>
            <p className="text-xs text-rose-800">
              Wipes all students, staff, fees, homework, exams, inquiries, and logs so you can test fresh onboarding again.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-rose-900 mb-1">Confirmation Text (Type RESET)</label>
                <input
                  value={resetText}
                  onChange={(e) => setResetText(e.target.value)}
                  placeholder='Type "RESET" to confirm'
                  className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={resetText !== 'RESET'}
                onClick={async () => {
                  await api.post('/api/settings/factory-reset', { confirmation: 'RESET' });
                  clearAuth();
                  window.location.href = '/login';
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Wipe & Restart Fresh
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'whatsapp' && (
        <form onSubmit={handleSave} className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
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
                <option value="twilio">Twilio WhatsApp API (Easiest Setup — Recommended)</option>
                <option value="meta">Meta WhatsApp Cloud API (Official Production)</option>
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
                    placeholder="e.g. edupulse_verify_secret"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Approved Template Name (Optional for 24h+ alerts)
                    </label>
                    <input
                      value={settings.whatsapp_template_name || ''}
                      onChange={(e) => setSettings({ ...settings, whatsapp_template_name: e.target.value })}
                      placeholder="e.g. hello_world or school_update"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Template Language Code</label>
                    <input
                      value={settings.whatsapp_template_lang || 'en'}
                      onChange={(e) => setSettings({ ...settings, whatsapp_template_lang: e.target.value })}
                      placeholder="en or en_US"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {settings.whatsapp_provider === 'twilio' && (
              <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Twilio Account SID</label>
                  <input
                    value={settings.twilio_account_sid || ''}
                    onChange={(e) => setSettings({ ...settings, twilio_account_sid: e.target.value })}
                    placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Twilio Auth Token</label>
                  <input
                    type="password"
                    value={settings.twilio_auth_token || ''}
                    onChange={(e) => setSettings({ ...settings, twilio_auth_token: e.target.value })}
                    placeholder="Your Twilio Auth Token"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">Twilio WhatsApp Sender Number</label>
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, twilio_whatsapp_number: '+14155238886' })}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Use Sandbox (+14155238886)
                    </button>
                  </div>
                  <input
                    value={settings.twilio_whatsapp_number || ''}
                    onChange={(e) => setSettings({ ...settings, twilio_whatsapp_number: e.target.value })}
                    placeholder="+14155238886 or your approved Twilio WhatsApp Sender"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Twilio Content Template SID (Required for Production Outside 24h Window)
                  </label>
                  <input
                    value={settings.twilio_content_sid || ''}
                    onChange={(e) => setSettings({ ...settings, twilio_content_sid: e.target.value })}
                    placeholder="HXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx (Leave blank only for 24h session / Sandbox)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    In Twilio Console → <strong>Content Template Builder</strong>, create one Utility WhatsApp template with body{' '}
                    <code className="bg-slate-200/70 px-1 rounded">{'{{1}}'}</code>, get WhatsApp approval, and paste its{' '}
                    <code className="bg-slate-200/70 px-1 rounded">HX...</code> SID here.
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed space-y-1">
                  <div>
                    <strong>Production (Your Own / School Number — Zero Parent Action):</strong> Any number entered above must first be registered &amp; approved under{' '}
                    <strong>Twilio Console → Messaging → Senders → WhatsApp Senders</strong> (linked to Meta Business). Once approved, parents do NOT need to send any join code.
                  </div>
                  <div>
                    <strong>Sandbox Testing Only (+14155238886):</strong> Every test parent phone must send your Sandbox <strong>join &lt;keyword&gt;</strong> message to <strong>+1 415 523 8886</strong> first (otherwise Twilio returns Error 63015).
                  </div>
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Fee Reminder Days Before Due</label>
                <input
                  type="number"
                  placeholder="e.g. 3"
                  value={settings.auto_fee_reminder_days_before ?? 3}
                  onChange={(e) => setSettings({ ...settings, auto_fee_reminder_days_before: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Overdue Fee Reminder Interval (Days)</label>
                <input
                  type="number"
                  placeholder="e.g. 5"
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

          {/* Webhook & Meta Setup Steps + Live Connection Test */}
          <div className="lg:col-span-5 min-w-0 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Send className="w-4 h-4 text-emerald-700" />
                Send Test WhatsApp Message
              </div>
              <p className="text-xs text-slate-500">
                Save your credentials first, then test delivery to your WhatsApp number ({settings.whatsapp_provider || 'simulator'} mode).
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Recipient Test WhatsApp Number *</label>
                <div className="flex gap-2">
                  <input
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                <button
                  type="button"
                  disabled={testingWa}
                  onClick={async () => {
                    setTestingWa(true);
                    setTestResult(null);
                    try {
                      const res = await api.post('/api/settings/test-whatsapp', { phone: testPhone });
                      setTestResult({
                        ok: res.ok,
                        detail: res.ok
                          ? `Sent via ${res.message?.provider} (Status: ${res.message?.delivery_status})`
                          : res.message?.error_message || 'Delivery failed',
                      });
                    } catch (err: any) {
                      setTestResult({ ok: false, detail: err?.message || 'Test request failed' });
                    } finally {
                      setTestingWa(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {testingWa ? 'Sending...' : 'Test Now'}
                </button>
                </div>
              </div>
              {testResult && (
                <div
                  className={`p-2.5 rounded-lg text-xs font-medium ${
                    testResult.ok
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border border-rose-200 text-rose-800'
                  }`}
                >
                  {testResult.ok ? '✅ ' : '❌ '}
                  {testResult.detail}
                </div>
              )}
            </div>

            <div className="bg-slate-950 text-slate-100 rounded-2xl p-5 space-y-4">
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
              {settings.whatsapp_provider === 'meta' ? (
                <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
                  <div className="font-bold text-emerald-300">Meta Cloud API Setup:</div>
                  <p>1. Open Meta for Developers → Create App → Add <strong>WhatsApp</strong> product.</p>
                  <p>2. In <strong>API Setup</strong>, copy <strong>Phone Number ID</strong> + <strong>Access Token</strong>.</p>
                  <p>3. Under <strong>Configuration → Webhook</strong>, paste the Webhook URL above and Verify Token: <code className="text-amber-300">{settings.whatsapp_verify_token}</code>, then subscribe to <strong>messages</strong>.</p>
                  <p>4. Save and click <strong>Test Now</strong> above!</p>
                </div>
              ) : (
                <div className="text-xs text-slate-300 space-y-2.5 leading-relaxed">
                  <div className="font-bold text-emerald-300">Twilio Paid Production Setup (Zero Parent Join Needed):</div>
                  <p>1. Upgrade your Twilio account and open <strong>Messaging → Senders → WhatsApp Senders</strong>.</p>
                  <p>2. Click <strong>New WhatsApp Sender</strong> to connect your own/school phone number (or a Twilio number) with Meta Business verification.</p>
                  <p>3. Create one WhatsApp Utility template in <strong>Content Template Builder</strong> with body <code className="text-amber-300">{'{{1}}'}</code>, submit for approval, and paste its <code className="text-amber-300">HX...</code> SID into <strong>Twilio Content Template SID</strong>.</p>
                  <p>4. Paste the Webhook URL above under your WhatsApp Sender&apos;s <strong>Incoming Message URL (POST)</strong>, enter Account SID + Auth Token + Sender Number, Save, and click <strong>Test Now</strong>!</p>
                  <div className="pt-1 border-t border-slate-800 text-[11px] text-slate-400">
                    <strong className="text-slate-200">Sandbox Quick Test:</strong> For temporary free testing, use <strong>+14155238886</strong> and send <strong>join &lt;code&gt;</strong> from each test phone to +1 415 523 8886.
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {tab === 'staff' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 min-w-0 space-y-5">
            <form onSubmit={handleAddStaff} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Users className="w-4 h-4 text-emerald-700" />
                Add Staff / Teacher Account
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Staff Full Name *</label>
                <input
                  required
                  placeholder="e.g. Priya Verma"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Staff Login Email *</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. priya@school.in"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Login Password * (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Set password for staff member"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Staff Role &amp; Access *</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="teacher">Teacher (Students, Homework, Exams, Notices &amp; Marks)</option>
                  <option value="admission">Admission Desk (Leads, WhatsApp Bot &amp; Students)</option>
                  <option value="accounts">Accounts / Fees (Fee Invoices &amp; Reminders)</option>
                  <option value="admin">Principal / Admin (Full Access)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Subjects / Department (Optional)</label>
                <input
                  placeholder="e.g. Mathematics &amp; Class 5 Teacher"
                  value={newUser.subjects}
                  onChange={(e) => setNewUser({ ...newUser, subjects: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              {newUser.role === 'teacher' && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700">
                    Assign Classes to Teacher (Only these students will be visible)
                  </div>
                  {classesList.length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      No classes created yet — create classes under <strong>Students &amp; Parents</strong> first, then assign here.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {classesList.map((c) => {
                        const checked = newUser.assignedClassIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              checked
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setNewUser({
                                  ...newUser,
                                  assignedClassIds: toggleClassSelection(newUser.assignedClassIds, c.id),
                                })
                              }
                            />
                            <span>
                              {c.name} {c.section}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer">
                Create Staff Account
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                try {
                  await api.post('/api/auth/change-password', pwForm);
                  setPwForm({ currentPassword: '', newPassword: '' });
                  notify('Your login password was updated successfully!');
                } catch (err: any) {
                  setError(err?.message || 'Failed to update password.');
                }
              }}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="w-4 h-4 text-emerald-700" />
                Change My Password
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Current Password *</label>
                <input
                  type="password"
                  required
                  placeholder="Enter your existing password"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">New Password * (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Enter new password"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button type="submit" className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">
                Update Password
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Assigned Classes</th>
                  <th className="px-4 py-3">Department / Subjects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((u) => {
                  const assigned: Array<{ id: number; name: string; section: string }> = u.assigned_classes || [];
                  const isEditing = editingTeacherId === u.id;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-bold text-slate-900">{u.name}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.role !== 'teacher' ? (
                          <span className="text-[11px] text-slate-400">Role-based</span>
                        ) : isEditing ? (
                          <div className="space-y-2 min-w-[200px]">
                            {classesList.length === 0 ? (
                              <span className="text-[11px] text-slate-500">No classes created yet.</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {classesList.map((c) => {
                                  const checked = editingClassIds.includes(c.id);
                                  return (
                                    <label
                                      key={c.id}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                        checked
                                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                          : 'bg-white border-slate-200 text-slate-600'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => setEditingClassIds(toggleClassSelection(editingClassIds, c.id))}
                                      />
                                      <span>
                                        {c.name} {c.section}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={savingClasses}
                                onClick={() => handleSaveTeacherClasses(u.id)}
                                className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {savingClasses ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTeacherId(null)}
                                className="px-2.5 py-1 rounded border border-slate-300 text-slate-600 text-[11px] font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {assigned.length > 0 ? (
                              assigned.map((c) => (
                                <span
                                  key={c.id}
                                  className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold text-[10px]"
                                >
                                  {c.name} {c.section}
                                </span>
                              ))
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-[10px]">
                                None assigned
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTeacherId(u.id);
                                setEditingClassIds(assigned.map((c) => c.id));
                              }}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Assign
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{u.subjects || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
