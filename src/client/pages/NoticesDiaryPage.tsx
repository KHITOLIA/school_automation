import React, { useEffect, useState } from 'react';
import { Bell, Calendar, Clock, FileText, Send, Trash2 } from 'lucide-react';
import { api, formatDateTime, getStoredUser } from '../lib/api';
import { FileUploadField } from '../components/FileUploadField';

const CATEGORIES = [
  { id: 'daily_diary', label: 'Daily Diary', badge: 'bg-emerald-100 text-emerald-800' },
  { id: 'important_notice', label: 'Important Notice', badge: 'bg-rose-100 text-rose-800' },
  { id: 'holiday', label: 'Holiday', badge: 'bg-amber-100 text-amber-800' },
  { id: 'ptm', label: 'PTM Schedule', badge: 'bg-violet-100 text-violet-800' },
  { id: 'event', label: 'Event Update', badge: 'bg-sky-100 text-sky-800' },
];

export const NoticesDiaryPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const [notices, setNotices] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [filter, setFilter] = useState('all');
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    category: 'daily_diary',
    title: '',
    content: '',
    targetType: isTeacher ? 'class' : 'all',
    classId: '',
    eventDate: '',
    sendNow: true,
    scheduledFor: '',
  });
  const [attachment, setAttachment] = useState<{ id: string; name: string } | null>(null);

  const load = async () => {
    const [nRes, cRes] = await Promise.all([
      api.get(`/api/notices?category=${filter}`),
      api.get('/api/classes'),
    ]);
    setNotices(nRes.notices || []);
    setClasses(cRes.classes || []);
    if (!form.classId && cRes.classes?.length) {
      setForm((p) => ({ ...p, classId: String(cRes.classes[0].id) }));
    }
  };

  useEffect(() => {
    load();
  }, [filter]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.post('/api/notices', {
      category: form.category,
      title: form.title,
      content: form.content,
      targetType: form.targetType,
      classId: form.targetType === 'class' ? Number(form.classId) : null,
      eventDate: form.eventDate || null,
      attachmentFileId: attachment?.id || null,
      attachmentName: attachment?.name || null,
      sendNow: form.sendNow,
      scheduledFor: !form.sendNow && form.scheduledFor ? new Date(form.scheduledFor).toISOString() : null,
    });

    setForm((p) => ({ ...p, title: '', content: '', eventDate: '', scheduledFor: '' }));
    setAttachment(null);
    notify(
      form.sendNow
        ? `Dispatched to ${res.sentCount} parents on WhatsApp!`
        : 'Scheduled for automatic WhatsApp delivery!'
    );
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">School Daily Diary, Notices, Holidays & PTM</h1>
        <p className="text-xs text-slate-500">
          Broadcast immediately or schedule future announcements to reach every parent on WhatsApp without missed circulars.
        </p>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          ✅ {toast}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleCreate} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Bell className="w-4 h-4 text-emerald-700" />
            Publish Diary / Notice / PTM
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Audience</label>
              <select
                value={isTeacher ? 'class' : form.targetType}
                onChange={(e) => setForm({ ...form, targetType: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {!isTeacher && <option value="all">Entire School</option>}
                <option value="class">{isTeacher ? 'My Assigned Class' : 'Specific Class'}</option>
              </select>
            </div>
          </div>

          {(isTeacher || form.targetType === 'class') && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Target Class &amp; Section *</label>
              <select
                value={form.classId}
                onChange={(e) => setForm({ ...form, classId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">
                  {classes.length === 0
                    ? isTeacher
                      ? 'No classes assigned to you yet'
                      : 'Create a class first'
                    : 'Select Class & Section'}
                </option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.section}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notice / Diary Title *</label>
            <input
              required
              placeholder="e.g. Saturday PTM Schedule / Winter Holiday"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Message Details (Sent on WhatsApp) *</label>
            <textarea
              required
              rows={4}
              placeholder="Write the full diary note, holiday details, or PTM instructions for parents..."
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Event / Holiday / PTM Date (Optional)</label>
            <input
              type="date"
              value={form.eventDate}
              onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <FileUploadField category="notice" value={attachment} onChange={setAttachment} />

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="radio"
                checked={form.sendNow}
                onChange={() => setForm({ ...form, sendNow: true })}
              />
              Send immediately on WhatsApp
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="radio"
                checked={!form.sendNow}
                onChange={() => setForm({ ...form, sendNow: false })}
              />
              Schedule automated dispatch
            </label>
            {!form.sendNow && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Scheduled Date &amp; Time *</label>
                <input
                  type="datetime-local"
                  required
                  value={form.scheduledFor}
                  onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {form.sendNow ? 'Broadcast on WhatsApp' : 'Schedule Dispatch'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                filter === 'all' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              All
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setFilter(c.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  filter === c.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {notices.map((n) => {
            const cat = CATEGORIES.find((c) => c.id === n.category);
            return (
              <div key={n.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cat?.badge || 'bg-slate-100'}`}>
                        {cat?.label || n.category}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        {n.target_type === 'class' ? `${n.class_name} ${n.class_section}` : 'Entire School'}
                      </span>
                      {n.event_date && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Calendar className="w-3 h-3" /> {n.event_date}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">{n.title}</h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {n.status !== 'sent' && (
                      <button
                        onClick={async () => {
                          const r = await api.post(`/api/notices/${n.id}/send-now`);
                          notify(`Sent to ${r.sentCount} parents!`);
                          load();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Send className="w-3 h-3" /> Send Now
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await api.delete(`/api/notices/${n.id}`);
                        load();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600 whitespace-pre-line">{n.content}</p>
                {n.attachment_file_id && (
                  <a
                    href={`/api/files/${n.attachment_file_id}/${encodeURIComponent(n.attachment_name || 'circular')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1"
                  >
                    <FileText className="w-3.5 h-3.5" /> {n.attachment_name}
                  </a>
                )}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                  <span>By {n.created_by} · {formatDateTime(n.created_at)}</span>
                  {n.status === 'scheduled' ? (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                      <Clock className="w-3.5 h-3.5" /> Scheduled for {formatDateTime(n.scheduled_for)}
                    </span>
                  ) : (
                    <span className="text-emerald-700 font-semibold">Sent to {n.sent_count} parents</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
