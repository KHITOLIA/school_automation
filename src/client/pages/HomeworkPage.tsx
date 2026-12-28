import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, Send, Trash2 } from 'lucide-react';
import { api, apiUrl, formatDateTime, formatDispatchResult, getStoredUser } from '../lib/api';
import { FileUploadField } from '../components/FileUploadField';

export const HomeworkPage: React.FC = () => {
  const user = getStoredUser();
  const isTeacher = user?.role === 'teacher';
  const [classes, setClasses] = useState<any[]>([]);
  const [homeworkList, setHomeworkList] = useState<any[]>([]);
  const [classId, setClassId] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [attachment, setAttachment] = useState<{ id: string; name: string } | null>(null);
  const [autoSend, setAutoSend] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [cRes, hRes] = await Promise.all([api.get('/api/classes'), api.get('/api/homework')]);
      setClasses(cRes.classes || []);
      setHomeworkList(hRes.homework || []);
      if (cRes.classes?.length) {
        setClassId((prev) => prev || String(cRes.classes[0].id));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load homework');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notify = (msg: string) => {
    setError(null);
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!classId) {
      setError('Please create and select a class first.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/homework', {
        classId: Number(classId),
        subject,
        title,
        description,
        dueDate,
        attachmentFileId: attachment?.id || null,
        attachmentName: attachment?.name || null,
        autoSend,
      });
      setTitle('');
      setDescription('');
      setAttachment(null);
      if (autoSend) {
        const outcome = formatDispatchResult(res, `Homework saved & dispatched to ${res.sentCount} parent(s) on WhatsApp!`);
        if (outcome.ok) notify(outcome.message);
        else setError(outcome.message);
      } else {
        notify('Homework saved as draft.');
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish homework.');
    } finally {
      setSaving(false);
    }
  };

  const handleResend = async (id: number) => {
    setError(null);
    try {
      const res = await api.post(`/api/homework/${id}/resend`);
      const outcome = formatDispatchResult(res, `Resent homework alert to ${res.sentCount} parent(s) on WhatsApp!`);
      if (outcome.ok) notify(outcome.message);
      else setError(outcome.message);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to resend homework.');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await api.delete(`/api/homework/${id}`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete homework.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Daily Homework Automation</h1>
        <p className="text-xs text-slate-500">
          Teachers post daily homework once—every parent of that class receives it instantly on WhatsApp with attachments.
        </p>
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

      {classes.length === 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          {isTeacher
            ? 'No classes assigned to you yet. Ask your School Admin to assign your classes under School & API Setup → Staff Accounts.'
            : 'No classes found yet. Go to Students & Parents to create a class and add students first.'}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Publish Form */}
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BookOpen className="w-4 h-4 text-emerald-700" />
            Upload & Broadcast Daily Homework
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Class &amp; Section *</label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">{classes.length === 0 ? 'Create a class first' : 'Select Class & Section'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.section} ({c.student_count} students)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Subject Name *</label>
              <input
                required
                placeholder="e.g. Mathematics"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Homework Topic / Title *</label>
            <input
              required
              placeholder="e.g. Chapter 5 Fractions — Practice Exercise 5.2"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Detailed Instructions for Students *</label>
            <textarea
              required
              rows={3}
              placeholder="e.g. Complete Q1 to Q10 in fair notebook..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Submission Due Date *</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <FileUploadField category="homework" value={attachment} onChange={setAttachment} />

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-emerald-50/60 border border-emerald-200/70 rounded-lg p-2.5">
            <input type="checkbox" checked={autoSend} onChange={(e) => setAutoSend(e.target.checked)} />
            Automatically send to all parents of this class on WhatsApp immediately
          </label>

          <button
            type="submit"
            disabled={saving || !classId}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {saving ? 'Dispatching...' : 'Publish & Send on WhatsApp'}
          </button>
        </form>

        {/* Homework Feed */}
        <div className="lg:col-span-7 space-y-3">
          {homeworkList.map((hw) => (
            <div key={hw.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold">
                      {hw.class_name} {hw.class_section}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {hw.subject}
                    </span>
                    <span className="text-[11px] text-slate-400">Due: {hw.due_date}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1.5">{hw.title}</h3>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleResend(hw.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                  >
                    <Send className="w-3 h-3" /> Resend
                  </button>
                  <button
                    onClick={() => handleDelete(hw.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{hw.description}</p>

              {hw.attachment_file_id && (
                <a
                  href={apiUrl(`/api/files/${hw.attachment_file_id}/${encodeURIComponent(hw.attachment_name || 'attachment')}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1"
                >
                  <FileText className="w-3.5 h-3.5" /> {hw.attachment_name}
                </a>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>By {hw.teacher_name} · {formatDateTime(hw.created_at)}</span>
                {Number(hw.sent_count || 0) > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Sent to {hw.sent_count} parents
                  </span>
                ) : (
                  <span className="text-amber-700 font-semibold">Saved (Not sent on live WhatsApp yet)</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
