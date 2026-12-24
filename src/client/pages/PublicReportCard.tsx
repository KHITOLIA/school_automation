import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Award, GraduationCap, Printer } from 'lucide-react';
import { apiUrl } from '../lib/api';

export const PublicReportCard: React.FC = () => {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(apiUrl(`/api/public/report-card/${token}`))
      .then(async (r) => {
        if (!r.ok) throw new Error('Report card not found');
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-rose-600">{error}</div>;
  }
  if (!data) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading digital report card...</div>;
  }

  const { reportCard: rc, school } = data;

  return (
    <div className="min-h-screen bg-[#F7F8F5] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex justify-end no-print">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print / Save PDF
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-950 text-white p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center">
                <GraduationCap className="w-7 h-7" />
              </div>
              <div>
                <h1 className="text-xl font-bold">{school?.school_name}</h1>
                <p className="text-xs text-slate-300">{school?.address} · {school?.phone}</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-emerald-300 font-bold">Progress Report</div>
              <div className="text-sm font-semibold">{rc.exam_cycle}</div>
            </div>
          </div>

          <div className="p-6 space-y-6">
            <div className="grid sm:grid-cols-3 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200/80 text-xs">
              <div>
                <div className="text-slate-500">Student Name</div>
                <div className="font-bold text-slate-900 text-sm">{rc.student_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Class & Section</div>
                <div className="font-bold text-slate-900 text-sm">{rc.class_name} {rc.class_section}</div>
              </div>
              <div>
                <div className="text-slate-500">Admission No / Roll No</div>
                <div className="font-bold text-slate-900 text-sm">{rc.admission_no} · #{rc.roll_no || '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Parent / Guardian</div>
                <div className="font-semibold text-slate-800">{rc.parent_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Attendance</div>
                <div className="font-semibold text-slate-800">{rc.attendance_pct ? `${rc.attendance_pct}%` : '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Class Rank</div>
                <div className="font-semibold text-slate-800">{rc.rank_in_class ? `#${rc.rank_in_class}` : '—'}</div>
              </div>
            </div>

            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-100 text-slate-600 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3 text-center">Marks Obtained</th>
                  <th className="px-4 py-3 text-center">Max Marks</th>
                  <th className="px-4 py-3 text-center">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(rc.subjects_json || []).map((s: any, idx: number) => (
                  <tr key={idx}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{s.subject}</td>
                    <td className="px-4 py-3 text-center font-bold tabular-nums">{s.marksObtained}</td>
                    <td className="px-4 py-3 text-center text-slate-600 tabular-nums">{s.maxMarks}</td>
                    <td className="px-4 py-3 text-center font-bold text-emerald-700">{s.grade}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-emerald-50 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-3">Grand Total</td>
                  <td className="px-4 py-3 text-center tabular-nums">{rc.total_obtained}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{rc.total_max}</td>
                  <td className="px-4 py-3 text-center text-emerald-800">
                    {Number(rc.percentage).toFixed(1)}% ({rc.overall_grade})
                  </td>
                </tr>
              </tfoot>
            </table>

            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4 flex items-start gap-3">
              <Award className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold text-amber-950">Class Teacher's Remarks</div>
                <div className="text-amber-900 mt-0.5">{rc.teacher_remarks || 'Good academic conduct.'}</div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex justify-between text-[11px] text-slate-500">
              <span>Class Teacher: {rc.class_teacher_name || 'Faculty'}</span>
              <span>Principal: {school?.principal_name}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
