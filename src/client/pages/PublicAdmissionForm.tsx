import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, GraduationCap, MapPin, Phone, Send } from 'lucide-react';

export const PublicAdmissionForm: React.FC = () => {
  const { token, slug } = useParams();
  const [school, setSchool] = useState<any>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    parentName: '',
    parentWhatsapp: '',
    parentEmail: '',
    studentName: '',
    dob: '',
    gender: 'Male',
    applyingClass: 'Class 1',
    previousSchool: '',
    transportNeeded: false,
    locality: '',
    preferredVisitDate: '',
  });

  useEffect(() => {
    const q = slug ? `?slug=${encodeURIComponent(slug)}` : '';
    fetch(`/api/public/apply/${token || ''}${q}`)
      .then((r) => r.json())
      .then((data) => {
        setSchool(data.school);
        if (data.inquiry) {
          setForm((prev) => ({
            ...prev,
            parentName: data.inquiry.parent_name || '',
            parentWhatsapp: data.inquiry.parent_whatsapp || '',
            parentEmail: data.inquiry.parent_email || '',
            studentName: data.inquiry.student_name || '',
            applyingClass: data.inquiry.applying_class || 'Class 1',
            transportNeeded: Boolean(data.inquiry.transport_needed),
            locality: data.inquiry.locality || '',
          }));
        }
      });
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/public/apply/${token || ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, schoolSlug: slug }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed');
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || 'Could not submit application');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F5] py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="bg-slate-950 text-white rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">{school?.school_name || 'School Online Admission Form'}</h1>
              <p className="text-xs text-emerald-300">Academic Session {school?.academic_session || '2026-27'} · Official Application</p>
            </div>
          </div>
          {school && (
            <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap gap-4 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-emerald-400" /> {school.address}</span>
              <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-emerald-400" /> {school.phone}</span>
            </div>
          )}
        </div>

        {submitted ? (
          <div className="bg-white rounded-2xl border border-emerald-200 p-8 text-center space-y-3 shadow-xs">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">Admission Form Submitted!</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Thank you, <strong>{form.parentName}</strong>! We have sent an instant confirmation to your WhatsApp (
              <strong>{form.parentWhatsapp}</strong>) and alerted our Admissions Department.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-4 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">Student & Parent Details</h2>
            {error && <div className="p-3 rounded-lg bg-rose-50 text-xs font-medium text-rose-700">{error}</div>}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Student Full Name *</label>
                <input
                  required
                  placeholder="e.g. Aarav Sharma"
                  value={form.studentName}
                  onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Class Applying For *</label>
                <input
                  required
                  placeholder="e.g. Class 4"
                  value={form.applyingClass}
                  onChange={(e) => setForm({ ...form, applyingClass: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Parent / Guardian Name *</label>
                <input
                  required
                  placeholder="e.g. Rajesh Sharma"
                  value={form.parentName}
                  onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Parent WhatsApp Number *</label>
                <input
                  required
                  placeholder="+919876543210"
                  value={form.parentWhatsapp}
                  onChange={(e) => setForm({ ...form, parentWhatsapp: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={form.dob}
                  onChange={(e) => setForm({ ...form, dob: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Parent Email</label>
                <input
                  type="email"
                  placeholder="e.g. rajesh.sharma@gmail.com"
                  value={form.parentEmail}
                  onChange={(e) => setForm({ ...form, parentEmail: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Previous School (if any)</label>
                <input
                  placeholder="e.g. St. Xavier High School"
                  value={form.previousSchool}
                  onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Preferred Campus Visit Date</label>
                <input
                  placeholder="e.g. Saturday 11:00 AM"
                  value={form.preferredVisitDate}
                  onChange={(e) => setForm({ ...form, preferredVisitDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.transportNeeded}
                  onChange={(e) => setForm({ ...form, transportNeeded: e.target.checked })}
                />
                Require School Bus Transport
              </label>
              {form.transportNeeded && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Residential Area / Sector (For Bus Route &amp; Stop Matching) *
                  </label>
                  <input
                    placeholder="e.g. Indirapuram, Sector 12"
                    value={form.locality}
                    onChange={(e) => setForm({ ...form, locality: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Submitting Form...' : 'Submit Admission Application'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
