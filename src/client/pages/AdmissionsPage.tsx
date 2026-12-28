import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Plus, Send, UserCheck, UserPlus } from 'lucide-react';
import { api, formatDateTime } from '../lib/api';

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-sky-100 text-sky-800',
  form_sent: 'bg-violet-100 text-violet-800',
  form_submitted: 'bg-amber-100 text-amber-800',
  follow_up: 'bg-orange-100 text-orange-800',
  admitted: 'ep-keep-status bg-emerald-100 text-emerald-800',
  closed: 'bg-slate-200 text-slate-600',
};

export const AdmissionsPage: React.FC = () => {
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [filter, setFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    parentName: '',
    parentWhatsapp: '',
    studentName: '',
    applyingClass: 'Class 1',
    transportNeeded: true,
    locality: '',
    sendFormNow: true,
  });

  const load = async () => {
    const [aRes, cRes] = await Promise.all([
      api.get(`/api/admissions?status=${filter}`),
      api.get('/api/classes'),
    ]);
    setInquiries(aRes.inquiries || []);
    setClasses(cRes.classes || []);
  };

  useEffect(() => {
    load();
  }, [filter]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/admissions', form);
    setShowAdd(false);
    setForm({
      parentName: '',
      parentWhatsapp: '',
      studentName: '',
      applyingClass: 'Class 1',
      transportNeeded: true,
      locality: '',
      sendFormNow: true,
    });
    showNotice('Inquiry logged & Admission Form sent on WhatsApp!');
    load();
  };

  const handleSendForm = async (id: number) => {
    const res = await api.post(`/api/admissions/${id}/send-form`);
    showNotice(`Admission form link sent via WhatsApp! (${res.formUrl})`);
    load();
  };

  const handleStatusChange = async (id: number, status: string) => {
    await api.patch(`/api/admissions/${id}`, { status });
    load();
  };

  const handleConvert = async (inq: any) => {
    const matchedClass = classes.find((c) => c.name.toLowerCase() === (inq.applying_class || '').toLowerCase());
    await api.post(`/api/admissions/${inq.id}/convert-to-student`, {
      classId: matchedClass?.id || classes[0]?.id,
    });
    showNotice(`${inq.student_name || 'Student'} enrolled! Welcome WhatsApp message sent to parent.`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Admission Inquiries & Leads Pipeline</h1>
          <p className="text-xs text-slate-500">
            Leads captured automatically from WhatsApp inquiries and the online Admission Form.
          </p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Inquiry & Send Form
        </button>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-5 grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Parent Name</label>
            <input
              required
              placeholder="e.g. Rajesh Sharma"
              value={form.parentName}
              onChange={(e) => setForm({ ...form, parentName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Parent WhatsApp *</label>
            <input
              required
              placeholder="+919876543210"
              value={form.parentWhatsapp}
              onChange={(e) => setForm({ ...form, parentWhatsapp: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Student Name</label>
            <input
              placeholder="e.g. Ananya Sharma"
              value={form.studentName}
              onChange={(e) => setForm({ ...form, studentName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Applying Class</label>
            <input
              placeholder="e.g. Class 4"
              value={form.applyingClass}
              onChange={(e) => setForm({ ...form, applyingClass: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Area / Transport</label>
            <input
              placeholder="e.g. Indirapuram"
              value={form.locality}
              onChange={(e) => setForm({ ...form, locality: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
              <input
                type="checkbox"
                checked={form.sendFormNow}
                onChange={(e) => setForm({ ...form, sendFormNow: e.target.checked })}
              />
              Auto-send form on WhatsApp
            </label>
            <button
              type="submit"
              className="ml-auto px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Save Inquiry
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {['all', 'new', 'form_sent', 'form_submitted', 'follow_up', 'admitted'].map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer transition ${
              filter === st
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Inquiries Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="px-4 py-3">Lead / Parent</th>
              <th className="px-4 py-3">Student & Class</th>
              <th className="px-4 py-3">Topic / Transport</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {inquiries.map((inq) => (
              <tr key={inq.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3.5">
                  <div className="font-bold text-slate-900">{inq.parent_name || 'Prospective Parent'}</div>
                  <div className="text-slate-500">{inq.parent_whatsapp}</div>
                  {inq.dept_notified && (
                    <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" /> Dept Notified
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5">
                  <div className="font-semibold text-slate-800">{inq.student_name || '—'}</div>
                  <div className="text-slate-500">{inq.applying_class || 'Class TBD'}</div>
                </td>
                <td className="px-4 py-3.5">
                  <div className="text-slate-800 font-medium">{inq.inquiry_topic || 'WhatsApp Inquiry'}</div>
                  <div className="text-slate-500">
                    {inq.transport_needed ? `Bus: ${inq.locality || 'Yes'}` : 'Self / Not specified'}
                    {inq.preferred_visit_date ? ` · Slot: ${inq.preferred_visit_date}` : ''}
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  <select
                    value={inq.status}
                    onChange={(e) => handleStatusChange(inq.id, e.target.value)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border-0 cursor-pointer ${
                      STATUS_COLORS[inq.status] || 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <option value="new">New</option>
                    <option value="form_sent">Form Sent</option>
                    <option value="form_submitted">Form Submitted</option>
                    <option value="follow_up">Follow Up</option>
                    <option value="admitted">Admitted</option>
                    <option value="closed">Closed</option>
                  </select>
                </td>
                <td className="px-4 py-3.5 text-slate-500">{formatDateTime(inq.updated_at)}</td>
                <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                  <a
                    href={`/apply/${inq.inquiry_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium"
                  >
                    <ExternalLink className="w-3 h-3" /> Form
                  </a>
                  <button
                    onClick={() => handleSendForm(inq.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 hover:bg-sky-100 font-semibold cursor-pointer"
                  >
                    <Send className="w-3 h-3" /> Send Form
                  </button>
                  {inq.status !== 'admitted' && (
                    <button
                      onClick={() => handleConvert(inq)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 font-semibold cursor-pointer"
                    >
                      <UserCheck className="w-3 h-3" /> Enroll
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {inquiries.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  <UserPlus className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                  No admission inquiries in this filter yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
