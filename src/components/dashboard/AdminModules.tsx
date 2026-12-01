import React, { useEffect, useState } from 'react';
import {
  Plus,
  Download,
  Edit,
  Trash2,
  Copy,
  KeyRound,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp, localizedText } from '../../context/AppContext';
import { ConfirmDialog, EmptyState, LoadingSkeleton, Modal, StatusLabel } from '../ui/Common';
import { LocationMap } from '../maps/LocationMap';

function downloadCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== ADMIN OVERVIEW ====================
export const AdminOverview: React.FC = () => {
  const { apiFetch, lang, t } = useApp();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<Record<string, unknown>>('/api/v1/dashboard/admin')
      .then(setData)
      .finally(() => setLoading(false));
  }, [apiFetch]);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (!data) return <EmptyState title={t.noData} />;

  const w = data.widgets as Record<string, number>;
  const charts = data.charts as {
    attendance_by_location: Array<Record<string, unknown>>;
    coach_attendance: Array<Record<string, unknown>>;
    course_enrollments: Array<Record<string, unknown>>;
  };
  const recent = (data.recent_attendance as Array<Record<string, unknown>>) || [];

  const kpis = [
    { label: lang === 'ar' ? 'إجمالي المدربين' : 'Total Coaches', value: w.total_coaches },
    { label: lang === 'ar' ? 'المدربون النشطون' : 'Active Coaches', value: w.active_coaches },
    { label: lang === 'ar' ? 'إجمالي المتدربين' : 'Total Trainees', value: w.total_trainees },
    { label: lang === 'ar' ? 'الدورات التدريبية' : 'Total Courses', value: w.total_courses },
    { label: lang === 'ar' ? 'الفيديوهات المنشورة' : 'Published Videos', value: w.published_videos },
    { label: lang === 'ar' ? 'الفعاليات القادمة' : 'Upcoming Events', value: w.upcoming_events },
    { label: lang === 'ar' ? 'حصص اليوم' : "Today's Sessions", value: w.today_sessions },
    { label: lang === 'ar' ? 'حضور اليوم' : "Today's Present", value: w.today_present_coaches },
    { label: lang === 'ar' ? 'تأخير اليوم' : "Today's Late", value: w.today_late_coaches },
    { label: lang === 'ar' ? 'غياب اليوم' : "Today's Absent", value: w.today_absent_coaches },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((k, idx) => (
          <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500 mb-1 truncate">{k.label}</div>
            <div className="text-2xl font-extrabold font-mono-num text-[#0B1F3A]">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Attendance by Location Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">
            {lang === 'ar' ? 'توزيع الحضور حسب المسبح' : 'Attendance by Location'}
          </h3>
          <div className="space-y-4">
            {charts.attendance_by_location.map((loc, idx) => {
              const total = Math.max(1, Number(loc.total || 0));
              const presentPct = Math.round((Number(loc.present_count || 0) / total) * 100);
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{localizedText(lang, String(loc.name), String(loc.name_ar))}</span>
                    <span className="font-mono-num text-slate-600">{String(loc.present_count || 0)}/{String(loc.total || 0)} ({presentPct}%)</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#087EA4] rounded-full" style={{ width: `${presentPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Course Enrollments Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#0B1F3A] mb-4">
            {lang === 'ar' ? 'الاشتراكات في الدورات التدريبية' : 'Course Enrollments'}
          </h3>
          <div className="space-y-4">
            {charts.course_enrollments.map((ce, idx) => {
              const count = Number(ce.enrollments || 0);
              const pct = Math.min(100, count * 20);
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="truncate">{localizedText(lang, String(ce.title), String(ce.title_ar))}</span>
                    <span className="font-mono-num text-[#087EA4]">{count}</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#22B8CF] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Attendance Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-[#0B1F3A]">
            {lang === 'ar' ? 'أحدث سجلات حضور المدربين' : 'Recent Coach Attendance'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F5F8FC] text-xs text-slate-600">
              <tr>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'المدرب' : 'Coach'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'الموقع' : 'Location'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'المسافة' : 'Distance'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recent.map((r) => (
                <tr key={String(r.id)} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold">{localizedText(lang, String(r.coach_name), String(r.coach_name_ar))}</td>
                  <td className="px-4 py-3 text-slate-600">{localizedText(lang, String(r.location_name), String(r.location_name_ar))}</td>
                  <td className="px-4 py-3 font-mono-num text-xs">{String(r.attendance_date)} · {String(r.scheduled_start)}</td>
                  <td className="px-4 py-3 font-mono-num text-xs">{r.checkin_distance_meters !== null ? `${r.checkin_distance_meters}m` : '—'}</td>
                  <td className="px-4 py-3"><StatusLabel status={String(r.status)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ==================== COACHES MANAGEMENT ====================
export const CoachesManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [coaches, setCoaches] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [resetId, setResetId] = useState<number | null>(null);
  const [newPass, setNewPass] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const [form, setForm] = useState({
    full_name: '', full_name_ar: '', email: '', phone: '', address: '',
    qualification: '', qualification_ar: '', experience_years: 3, specialization: '', specialization_ar: '',
    employment_status: 'full_time', emergency_contact: '', grace_period_minutes: '', early_checkin_minutes: '', password: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<Array<Record<string, unknown>>>(`/api/v1/coaches?search=${encodeURIComponent(search)}`);
      setCoaches(rows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [search]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      full_name: '', full_name_ar: '', email: '', phone: '', address: '',
      qualification: '', qualification_ar: '', experience_years: 3, specialization: '', specialization_ar: '',
      employment_status: 'full_time', emergency_contact: '', grace_period_minutes: '', early_checkin_minutes: '', password: 'Coach@123',
    });
    setModalOpen(true);
  };

  const openEdit = (c: Record<string, unknown>) => {
    setEditing(c);
    setForm({
      full_name: String(c.full_name || ''),
      full_name_ar: String(c.full_name_ar || ''),
      email: String(c.email || ''),
      phone: String(c.phone || ''),
      address: String(c.address || ''),
      qualification: String(c.qualification || ''),
      qualification_ar: String(c.qualification_ar || ''),
      experience_years: Number(c.experience_years || 1),
      specialization: String(c.specialization || ''),
      specialization_ar: String(c.specialization_ar || ''),
      employment_status: String(c.employment_status || 'full_time'),
      emergency_contact: String(c.emergency_contact || ''),
      grace_period_minutes: c.grace_period_minutes !== null ? String(c.grace_period_minutes) : '',
      early_checkin_minutes: c.early_checkin_minutes !== null ? String(c.early_checkin_minutes) : '',
      password: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/v1/coaches/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await apiFetch('/api/v1/coaches', { method: 'POST', body: JSON.stringify(form) });
      }
      setModalOpen(false);
      notify(lang === 'ar' ? 'تم حفظ بيانات المدرب' : 'Coach saved', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleToggle = async (id: number) => {
    await apiFetch(`/api/v1/coaches/${id}/toggle-status`, { method: 'POST' });
    load();
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetId) return;
    try {
      await apiFetch(`/api/v1/coaches/${resetId}/reset-password`, { method: 'POST', body: JSON.stringify({ password: newPass }) });
      setResetId(null);
      setNewPass('');
      notify(lang === 'ar' ? 'تم تحديث كلمة المرور' : 'Password updated', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          placeholder={t.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm w-64"
        />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => downloadCsv('coaches.csv', coaches)} className="px-3.5 py-2 bg-white border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
            <Download className="w-4 h-4" /> {t.exportCsv}
          </button>
          <button type="button" onClick={openCreate} className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> {t.create}
          </button>
        </div>
      </div>

      {loading ? <LoadingSkeleton /> : coaches.length === 0 ? <EmptyState title={t.noData} /> : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F5F8FC] text-xs text-slate-600">
              <tr>
                <th className="text-start px-4 py-3">#</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'المدرب' : 'Coach'}</th>
                <th className="text-start px-4 py-3">{t.phone}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'التخصص' : 'Specialization'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'المواقع / الحصص' : 'Pools / Sessions'}</th>
                <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className="text-end px-4 py-3">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {coaches.map((c) => (
                <tr key={String(c.id)} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono-num text-xs">{String(c.id)}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#0B1F3A]">{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</div>
                    <div className="text-xs text-slate-500">{String(c.email)}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs">{String(c.phone)}</td>
                  <td className="px-4 py-3 text-xs">{localizedText(lang, String(c.specialization), String(c.specialization_ar))}</td>
                  <td className="px-4 py-3 font-mono-num text-xs">{String(c.assigned_locations_count || 0)} · {String(c.schedules_count || 0)}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => handleToggle(Number(c.id))}>
                      <StatusLabel status={String(c.account_status)} />
                    </button>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => openEdit(c)} className="p-1.5 text-slate-600 hover:text-[#087EA4]"><Edit className="w-4 h-4" /></button>
                      <button type="button" onClick={() => setResetId(Number(c.id))} className="p-1.5 text-slate-600 hover:text-amber-600"><KeyRound className="w-4 h-4" /></button>
                      <button type="button" onClick={() => setDeleteId(Number(c.id))} className="p-1.5 text-slate-600 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.edit : t.create}>
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input required placeholder={t.fullNameEn} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required placeholder={t.fullNameAr} value={form.full_name_ar} onChange={(e) => setForm({ ...form, full_name_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          {!editing && <input required type="email" placeholder={t.email} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />}
          <input required placeholder={t.phone} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input placeholder={lang === 'ar' ? 'المؤهل (EN)' : 'Qualification (EN)'} value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input placeholder={lang === 'ar' ? 'المؤهل (AR)' : 'Qualification (AR)'} value={form.qualification_ar} onChange={(e) => setForm({ ...form, qualification_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input placeholder={lang === 'ar' ? 'التخصص (EN)' : 'Specialization (EN)'} value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input placeholder={lang === 'ar' ? 'التخصص (AR)' : 'Specialization (AR)'} value={form.specialization_ar} onChange={(e) => setForm({ ...form, specialization_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input type="number" placeholder={lang === 'ar' ? 'سنوات الخبرة' : 'Experience Years'} value={form.experience_years} onChange={(e) => setForm({ ...form, experience_years: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input type="number" placeholder={lang === 'ar' ? 'فترة سماح مخصصة (اختياري)' : 'Custom Grace Min (optional)'} value={form.grace_period_minutes} onChange={(e) => setForm({ ...form, grace_period_minutes: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          {!editing && <input type="password" placeholder={t.password} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-2" />}
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold bg-[#087EA4] text-white rounded-lg">{t.save}</button>
          </div>
        </form>
      </Modal>

      <Modal open={resetId !== null} onClose={() => setResetId(null)} title={lang === 'ar' ? 'إعادة تعيين كلمة المرور' : 'Reset Coach Password'} maxWidth="max-w-sm">
        <form onSubmit={handleResetPassword} className="space-y-4">
          <input type="password" required minLength={6} placeholder={t.password} value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <button type="submit" className="w-full py-2 bg-[#087EA4] text-white text-sm font-semibold rounded-lg">{t.save}</button>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteId !== null}
        title={t.delete}
        message={t.confirmDelete}
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) await apiFetch(`/api/v1/coaches/${deleteId}`, { method: 'DELETE' });
          setDeleteId(null);
          load();
        }}
      />
    </div>
  );
};

// ==================== TRAINING LOCATIONS + LEAFLET PICKER ====================
export const LocationsManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [locations, setLocations] = useState<Array<Record<string, unknown>>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState({
    name: '', name_ar: '', code: '', address: '', city: 'Cairo',
    latitude: 30.0691, longitude: 31.3095, gps_radius_meters: 150, contact_info: '', status: 'active',
  });

  const load = async () => {
    const rows = await apiFetch<Array<Record<string, unknown>>>('/api/v1/locations');
    setLocations(rows);
  };
  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/v1/locations/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
      } else {
        await apiFetch('/api/v1/locations', { method: 'POST', body: JSON.stringify(form) });
      }
      setModalOpen(false);
      notify(lang === 'ar' ? 'تم حفظ موقع التدريب' : 'Location saved', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const mapPoints = locations.map((l) => ({
    id: Number(l.id),
    name: localizedText(lang, String(l.name), String(l.name_ar)),
    latitude: Number(l.latitude),
    longitude: Number(l.longitude),
    radiusMeters: Number(l.gps_radius_meters),
  }));

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-600">
          {lang === 'ar' ? 'انقر على الخريطة داخل نموذج الإضافة/التعديل لتحديد إحداثيات المسبح ونطاق الـ GPS.' : 'Click on the map inside Create/Edit to pick exact pool coordinates and GPS perimeter.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', name_ar: '', code: `POOL-${Date.now().toString().slice(-4)}`, address: '', city: 'Cairo', latitude: 30.05, longitude: 31.25, gps_radius_meters: 150, contact_info: '', status: 'active' });
            setModalOpen(true);
          }}
          className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> {t.create}
        </button>
      </div>

      <LocationMap locations={mapPoints} heightClass="h-80" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {locations.map((l) => (
          <div key={String(l.id)} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-mono-num text-[#087EA4] font-semibold">{String(l.code)}</span>
                <StatusLabel status={String(l.status)} />
              </div>
              <h3 className="font-bold text-[#0B1F3A] mb-1">{localizedText(lang, String(l.name), String(l.name_ar))}</h3>
              <p className="text-xs text-slate-500 mb-3">{String(l.address)}, {String(l.city)}</p>
              <div className="text-xs font-mono-num text-slate-600">
                {Number(l.latitude).toFixed(4)}, {Number(l.longitude).toFixed(4)} · {t.allowedRadius}: {String(l.gps_radius_meters)}m
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditing(l);
                  setForm({
                    name: String(l.name), name_ar: String(l.name_ar), code: String(l.code),
                    address: String(l.address), city: String(l.city),
                    latitude: Number(l.latitude), longitude: Number(l.longitude),
                    gps_radius_meters: Number(l.gps_radius_meters),
                    contact_info: String(l.contact_info || ''), status: String(l.status),
                  });
                  setModalOpen(true);
                }}
                className="text-xs font-semibold text-[#087EA4] px-2 py-1"
              >
                {t.edit}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/v1/locations/${l.id}`, { method: 'DELETE' });
                  load();
                }}
                className="text-xs font-semibold text-red-600 px-2 py-1"
              >
                {t.archived}
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? t.edit : t.create} maxWidth="max-w-3xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input required placeholder="Name (EN)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input required placeholder="الاسم (AR)" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input required placeholder="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
            <input required placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-2" />
            <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input type="number" step="0.000001" required placeholder="Latitude" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
            <input type="number" step="0.000001" required placeholder="Longitude" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
            <input type="number" min="20" required placeholder="GPS Radius (m)" value={form.gps_radius_meters} onChange={(e) => setForm({ ...form, gps_radius_meters: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#087EA4] mb-2">
              {lang === 'ar' ? 'اضغط على الخريطة لاختيار الموقع الدقيق:' : 'Click on map to pick coordinates:'}
            </p>
            <LocationMap
              locations={[]}
              selectedCenter={{ lat: form.latitude, lng: form.longitude, radius: form.gps_radius_meters }}
              interactivePicker
              onPickCoordinates={(lat, lng) => setForm((f) => ({ ...f, latitude: lat, longitude: lng }))}
              heightClass="h-64"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ==================== COACH LOCATION ASSIGNMENTS ====================
export const AssignmentsManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [coaches, setCoaches] = useState<Array<Record<string, unknown>>>([]);
  const [locations, setLocations] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({ coach_id: '', location_id: '', start_date: new Date().toISOString().slice(0, 10), end_date: '' });

  const load = async () => {
    const [a, c, l] = await Promise.all([
      apiFetch<Array<Record<string, unknown>>>('/api/v1/assignments'),
      apiFetch<Array<Record<string, unknown>>>('/api/v1/coaches'),
      apiFetch<Array<Record<string, unknown>>>('/api/v1/locations'),
    ]);
    setAssignments(a);
    setCoaches(c);
    setLocations(l);
  };
  useEffect(() => { load(); }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/assignments', { method: 'POST', body: JSON.stringify(form) });
      notify(lang === 'ar' ? 'تم تعيين الموقع للمدرب' : 'Location assigned to coach', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAssign} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold mb-1">{lang === 'ar' ? 'المدرب' : 'Coach'}</label>
          <select required value={form.coach_id} onChange={(e) => setForm({ ...form, coach_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">--</option>
            {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">{lang === 'ar' ? 'المسبح' : 'Pool Location'}</label>
          <select required value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">--</option>
            {locations.map((l) => <option key={String(l.id)} value={String(l.id)}>{localizedText(lang, String(l.name), String(l.name_ar))}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">{lang === 'ar' ? 'من تاريخ' : 'Start Date'}</label>
          <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">{lang === 'ar' ? 'إلى تاريخ' : 'End Date'}</label>
          <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        </div>
        <button type="submit" className="py-2 px-4 bg-[#087EA4] text-white text-sm font-semibold rounded-lg">{t.create}</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#F5F8FC] text-xs text-slate-600">
            <tr>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المدرب' : 'Coach'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المسبح' : 'Location'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الفترة' : 'Effective'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              <th className="text-end px-4 py-3">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignments.map((a) => (
              <tr key={String(a.id)}>
                <td className="px-4 py-3 font-semibold">{localizedText(lang, String(a.coach_name), String(a.coach_name_ar))}</td>
                <td className="px-4 py-3">{localizedText(lang, String(a.location_name), String(a.location_name_ar))} ({String(a.location_code)})</td>
                <td className="px-4 py-3 font-mono-num text-xs">{String(a.start_date)} → {a.end_date ? String(a.end_date) : '∞'}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/v1/assignments/${a.id}`, { method: 'PUT', body: JSON.stringify({ is_active: Number(a.is_active) === 0 }) });
                      load();
                    }}
                  >
                    <StatusLabel status={Number(a.is_active) === 1 ? 'active' : 'inactive'} />
                  </button>
                </td>
                <td className="px-4 py-3 text-end">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/v1/assignments/${a.id}`, { method: 'DELETE' });
                      load();
                    }}
                    className="text-red-600 p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ==================== SCHEDULES & EXCEPTIONS ====================
export const SchedulesManager: React.FC = () => {
  const { apiFetch, lang, t, notify, user } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'head_coach';
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [exceptions, setExceptions] = useState<Array<Record<string, unknown>>>([]);
  const [coaches, setCoaches] = useState<Array<Record<string, unknown>>>([]);
  const [locations, setLocations] = useState<Array<Record<string, unknown>>>([]);
  const [viewMode, setViewMode] = useState<'weekly' | 'daily' | 'monthly'>('weekly');
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());
  const [coachFilter, setCoachFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');

  const [schedModal, setSchedModal] = useState(false);
  const [excModal, setExcModal] = useState(false);
  const [copyModal, setCopyModal] = useState(false);

  const [schedForm, setSchedForm] = useState({
    coach_id: '', location_id: '', day_of_week: 6, start_time: '09:00', end_time: '12:00',
    grace_period: '', early_checkin_window: '',
  });
  const [excForm, setExcForm] = useState({
    schedule_id: '', coach_id: '', exception_date: new Date().toISOString().slice(0, 10),
    exception_type: 'modify', override_location_id: '', override_start_time: '10:00', override_end_time: '13:00', reason: '',
  });
  const [copyForm, setCopyForm] = useState({ source_coach_id: '', target_coach_id: '', source_day: '', target_days: [0, 1, 2, 3, 4] as number[] });

  const load = async () => {
    const qs = new URLSearchParams();
    if (coachFilter) qs.set('coach_id', coachFilter);
    if (locationFilter) qs.set('location_id', locationFilter);

    const reqs: Promise<unknown>[] = [
      apiFetch(`/api/v1/schedules?${qs.toString()}`),
      apiFetch('/api/v1/schedule-exceptions'),
      apiFetch('/api/v1/locations'),
    ];
    if (isAdmin) reqs.push(apiFetch('/api/v1/coaches'));
    const [s, ex, l, c] = await Promise.all(reqs);
    setSchedules(s as Array<Record<string, unknown>>);
    setExceptions(ex as Array<Record<string, unknown>>);
    setLocations(l as Array<Record<string, unknown>>);
    if (c) setCoaches(c as Array<Record<string, unknown>>);
  };

  useEffect(() => { load(); }, [coachFilter, locationFilter]);

  const handleCreateSched = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/schedules', { method: 'POST', body: JSON.stringify(schedForm) });
      setSchedModal(false);
      notify(lang === 'ar' ? 'تمت إضافة الحصة للجدول' : 'Session added to schedule', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Conflict or validation error', 'error');
    }
  };

  const handleCreateException = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/schedule-exceptions', { method: 'POST', body: JSON.stringify(excForm) });
      setExcModal(false);
      notify(lang === 'ar' ? 'تم حفظ الاستثناء دون تغيير الجدول الأساسي' : 'Exception saved without modifying recurring schedule', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleCopyWeek = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ created: number; skipped: number }>('/api/v1/schedules/copy-week', { method: 'POST', body: JSON.stringify(copyForm) });
      setCopyModal(false);
      notify(lang === 'ar' ? `تم نسخ ${res.created} حصة وتخطي ${res.skipped} تعارض` : `Copied ${res.created} sessions (${res.skipped} conflicts skipped)`, 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 bg-white border border-slate-200 rounded-lg">
            {(['weekly', 'daily', 'monthly'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${viewMode === m ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'}`}
              >
                {m === 'weekly' ? (lang === 'ar' ? 'أسبوعي' : 'Weekly') : m === 'daily' ? (lang === 'ar' ? 'يومي' : 'Daily') : (lang === 'ar' ? 'شهري' : 'Monthly')}
              </button>
            ))}
          </div>

          {isAdmin && (
            <select value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs">
              <option value="">{lang === 'ar' ? 'كل المدربين' : 'All Coaches'}</option>
              {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
            </select>
          )}
          <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs">
            <option value="">{lang === 'ar' ? 'كل المسابح' : 'All Pools'}</option>
            {locations.map((l) => <option key={String(l.id)} value={String(l.id)}>{localizedText(lang, String(l.name), String(l.name_ar))}</option>)}
          </select>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setCopyModal(true)} className="px-3 py-2 bg-white border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
              <Copy className="w-3.5 h-3.5" /> {lang === 'ar' ? 'نسخ أسبوعي' : 'Copy Week'}
            </button>
            <button type="button" onClick={() => setExcModal(true)} className="px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold rounded-lg">
              {lang === 'ar' ? '+ استثناء تاريخ محدد' : '+ Date Exception'}
            </button>
            <button type="button" onClick={() => setSchedModal(true)} className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> {t.create}
            </button>
          </div>
        )}
      </div>

      {/* Calendar Views */}
      {viewMode === 'weekly' ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {[6, 0, 1, 2, 3, 4, 5].map((dow) => {
            const daySessions = schedules.filter((s) => Number(s.day_of_week) === dow);
            return (
              <div key={dow} className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col gap-2">
                <div className="text-xs font-bold text-[#0B1F3A] pb-2 border-b border-slate-100">{t.days[dow]}</div>
                {daySessions.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-4 text-center">—</div>
                ) : (
                  daySessions.map((s) => (
                    <div key={String(s.id)} className="p-2.5 rounded-lg bg-[#F5F8FC] border border-slate-200 text-xs space-y-1">
                      <div className="font-mono-num font-bold text-[#087EA4]">{String(s.start_time)} - {String(s.end_time)}</div>
                      <div className="font-semibold text-[#0B1F3A] truncate">{localizedText(lang, String(s.coach_name), String(s.coach_name_ar))}</div>
                      <div className="text-[11px] text-slate-600 truncate">{localizedText(lang, String(s.location_name), String(s.location_name_ar))}</div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/v1/schedules/${s.id}`, { method: 'DELETE' });
                            load();
                          }}
                          className="text-[11px] text-red-600 hover:underline pt-1"
                        >
                          {t.delete}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'daily' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {t.days.map((d, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSelectedDay(i)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${selectedDay === i ? 'bg-[#087EA4] text-white' : 'bg-[#F5F8FC] text-slate-600'}`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {schedules.filter((s) => Number(s.day_of_week) === selectedDay).map((s) => (
              <div key={String(s.id)} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <span className="font-mono-num font-bold text-[#087EA4] me-3">{String(s.start_time)} - {String(s.end_time)}</span>
                  <span className="font-bold">{localizedText(lang, String(s.coach_name), String(s.coach_name_ar))}</span>
                </div>
                <span className="text-slate-600 text-xs">{localizedText(lang, String(s.location_name), String(s.location_name_ar))}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold mb-3">{lang === 'ar' ? 'نظرة شهرية (الـ 30 يوماً القادمة)' : '30-Day Monthly Schedule Preview'}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-6 gap-2">
            {Array.from({ length: 30 }).map((_, idx) => {
              const d = new Date(Date.now() + idx * 86400000);
              const dateStr = d.toISOString().slice(0, 10);
              const dow = d.getDay();
              const count = schedules.filter((s) => Number(s.day_of_week) === dow).length;
              const hasExc = exceptions.some((ex) => String(ex.exception_date) === dateStr);
              return (
                <div key={dateStr} className="p-2.5 rounded-lg border border-slate-200 text-xs">
                  <div className="font-mono-num font-bold text-[#0B1F3A]">{dateStr}</div>
                  <div className="text-slate-500">{t.days[dow]} · {count}</div>
                  {hasExc && <div className="text-amber-700 font-semibold mt-0.5">{lang === 'ar' ? 'استثناء' : 'Exception'}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Exceptions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-[#0B1F3A]">
          {lang === 'ar' ? 'استثناءات التواريخ المحددة (لا تغيّر الجدول الأسبوعي)' : 'Date-Specific Schedule Exceptions'}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F5F8FC] text-xs text-slate-600">
              <tr>
                <th className="text-start px-4 py-2.5">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                <th className="text-start px-4 py-2.5">{lang === 'ar' ? 'المدرب' : 'Coach'}</th>
                <th className="text-start px-4 py-2.5">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                <th className="text-start px-4 py-2.5">{lang === 'ar' ? 'التعديل' : 'Override'}</th>
                <th className="text-start px-4 py-2.5">{t.reason}</th>
                {isAdmin && <th className="text-end px-4 py-2.5">{t.delete}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exceptions.map((ex) => (
                <tr key={String(ex.id)}>
                  <td className="px-4 py-2.5 font-mono-num text-xs">{String(ex.exception_date)}</td>
                  <td className="px-4 py-2.5 font-semibold">{localizedText(lang, String(ex.coach_name), String(ex.coach_name_ar))}</td>
                  <td className="px-4 py-2.5 text-xs uppercase font-semibold text-amber-700">{String(ex.exception_type)}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {ex.override_location_name ? localizedText(lang, String(ex.override_location_name), String(ex.override_location_name_ar)) : '—'}
                    {ex.override_start_time ? ` (${ex.override_start_time} - ${ex.override_end_time})` : ''}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{String(ex.reason || '')}</td>
                  {isAdmin && (
                    <td className="px-4 py-2.5 text-end">
                      <button type="button" onClick={async () => { await apiFetch(`/api/v1/schedule-exceptions/${ex.id}`, { method: 'DELETE' }); load(); }} className="text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <Modal open={schedModal} onClose={() => setSchedModal(false)} title={t.create}>
        <form onSubmit={handleCreateSched} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select required value={schedForm.coach_id} onChange={(e) => setSchedForm({ ...schedForm, coach_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{lang === 'ar' ? 'اختر المدرب' : 'Select Coach'}</option>
            {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
          </select>
          <select required value={schedForm.location_id} onChange={(e) => setSchedForm({ ...schedForm, location_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{lang === 'ar' ? 'اختر المسبح' : 'Select Pool'}</option>
            {locations.map((l) => <option key={String(l.id)} value={String(l.id)}>{localizedText(lang, String(l.name), String(l.name_ar))}</option>)}
          </select>
          <select value={schedForm.day_of_week} onChange={(e) => setSchedForm({ ...schedForm, day_of_week: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            {t.days.map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input type="time" required value={schedForm.start_time} onChange={(e) => setSchedForm({ ...schedForm, start_time: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input type="time" required value={schedForm.end_time} onChange={(e) => setSchedForm({ ...schedForm, end_time: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          </div>
          <input type="number" placeholder={lang === 'ar' ? 'فترة السماح (اختياري)' : 'Grace Min (optional)'} value={schedForm.grace_period} onChange={(e) => setSchedForm({ ...schedForm, grace_period: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input type="number" placeholder={lang === 'ar' ? 'الحضور المبكر (اختياري)' : 'Early Window Min (optional)'} value={schedForm.early_checkin_window} onChange={(e) => setSchedForm({ ...schedForm, early_checkin_window: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setSchedModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
          </div>
        </form>
      </Modal>

      <Modal open={excModal} onClose={() => setExcModal(false)} title={lang === 'ar' ? 'إضافة استثناء لتاريخ محدد' : 'Add Schedule Exception'}>
        <form onSubmit={handleCreateException} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <select required value={excForm.coach_id} onChange={(e) => setExcForm({ ...excForm, coach_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{lang === 'ar' ? 'المدرب' : 'Coach'}</option>
            {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
          </select>
          <input type="date" required value={excForm.exception_date} onChange={(e) => setExcForm({ ...excForm, exception_date: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <select value={excForm.exception_type} onChange={(e) => setExcForm({ ...excForm, exception_type: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="modify">{lang === 'ar' ? 'تعديل موقع/توقيت' : 'Modify Session'}</option>
            <option value="cancel">{lang === 'ar' ? 'إلغاء الحصة' : 'Cancel Session'}</option>
            <option value="special">{lang === 'ar' ? 'حصة خاصة إضافية' : 'Special Session'}</option>
          </select>
          <select value={excForm.schedule_id} onChange={(e) => setExcForm({ ...excForm, schedule_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{lang === 'ar' ? 'الحصة الأصلية (اختياري)' : 'Original Session (optional)'}</option>
            {schedules.filter((s) => !excForm.coach_id || String(s.coach_id) === excForm.coach_id).map((s) => (
              <option key={String(s.id)} value={String(s.id)}>{t.days[Number(s.day_of_week)]} {String(s.start_time)}-{String(s.end_time)}</option>
            ))}
          </select>
          {excForm.exception_type !== 'cancel' && (
            <>
              <select value={excForm.override_location_id} onChange={(e) => setExcForm({ ...excForm, override_location_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
                <option value="">{lang === 'ar' ? 'المسبح البديل' : 'Override Pool'}</option>
                {locations.map((l) => <option key={String(l.id)} value={String(l.id)}>{localizedText(lang, String(l.name), String(l.name_ar))}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={excForm.override_start_time} onChange={(e) => setExcForm({ ...excForm, override_start_time: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                <input type="time" value={excForm.override_end_time} onChange={(e) => setExcForm({ ...excForm, override_end_time: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
              </div>
            </>
          )}
          <input required placeholder={t.reason} value={excForm.reason} onChange={(e) => setExcForm({ ...excForm, reason: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-2" />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setExcModal(false)} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
          </div>
        </form>
      </Modal>

      <Modal open={copyModal} onClose={() => setCopyModal(false)} title={lang === 'ar' ? 'نسخ الجدول الأسبوعي' : 'Copy Weekly Schedule'}>
        <form onSubmit={handleCopyWeek} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <select required value={copyForm.source_coach_id} onChange={(e) => setCopyForm({ ...copyForm, source_coach_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
              <option value="">{lang === 'ar' ? 'المدرب المصدر' : 'Source Coach'}</option>
              {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
            </select>
            <select value={copyForm.target_coach_id} onChange={(e) => setCopyForm({ ...copyForm, target_coach_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
              <option value="">{lang === 'ar' ? 'نفس المدرب أو اختر مدرباً' : 'Target Coach (optional)'}</option>
              {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {t.days.map((d, i) => (
              <label key={i} className="inline-flex items-center gap-1.5 text-xs bg-[#F5F8FC] px-2.5 py-1.5 rounded-lg border border-slate-200">
                <input
                  type="checkbox"
                  checked={copyForm.target_days.includes(i)}
                  onChange={(e) => setCopyForm((f) => ({
                    ...f,
                    target_days: e.target.checked ? [...f.target_days, i] : f.target_days.filter((x) => x !== i),
                  }))}
                />
                <span>{d}</span>
              </label>
            ))}
          </div>
          <button type="submit" className="w-full py-2.5 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
        </form>
      </Modal>
    </div>
  );
};

// ==================== ATTENDANCE REPORTS & MANUAL OVERRIDE + AUDIT ====================
export const AttendanceReportsManager: React.FC = () => {
  const { apiFetch, lang, t, notify, user } = useApp();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'head_coach';
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [overrideRow, setOverrideRow] = useState<Record<string, unknown> | null>(null);
  const [overrideStatus, setOverrideStatus] = useState('present');
  const [overrideReason, setOverrideReason] = useState('');
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [auditModalOpen, setAuditModalOpen] = useState(false);

  const load = async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set('status', statusFilter);
    if (search) qs.set('search', search);
    const hist = await apiFetch<Array<Record<string, unknown>>>(`/api/v1/attendance/history?${qs.toString()}`);
    setRecords(hist);
    if (isAdmin) {
      const rep = await apiFetch<{ summary: Record<string, number> }>('/api/v1/attendance/reports');
      setSummary(rep.summary);
    }
  };
  useEffect(() => { load(); }, [statusFilter, search]);

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideRow) return;
    try {
      await apiFetch(`/api/v1/attendance/${overrideRow.id}/override`, {
        method: 'PUT',
        body: JSON.stringify({ status: overrideStatus, reason: overrideReason }),
      });
      setOverrideRow(null);
      setOverrideReason('');
      notify(lang === 'ar' ? 'تم تعديل الحضور وتسجيله في سجل التدقيق' : 'Attendance corrected with audit log', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const viewAudit = async (id: number) => {
    const logs = await apiFetch<Array<Record<string, unknown>>>(`/api/v1/attendance/${id}/audit-logs`);
    setAuditLogs(logs);
    setAuditModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{t.present}</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-700">{summary.present_count || 0}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{t.late}</div>
            <div className="text-2xl font-bold font-mono-num text-amber-700">{summary.late_count || 0}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{t.absent}</div>
            <div className="text-2xl font-bold font-mono-num text-red-700">{summary.absent_count || 0}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{t.early_leave}</div>
            <div className="text-2xl font-bold font-mono-num text-amber-700">{summary.early_leave_count || 0}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{lang === 'ar' ? 'ساعات العمل' : 'Working Hours'}</div>
            <div className="text-2xl font-bold font-mono-num text-[#087EA4]">{Math.round((summary.total_working_minutes || 0) / 60)}h</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input type="search" placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} className="px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm" />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm">
            <option value="">{t.all}</option>
            <option value="present">{t.present}</option>
            <option value="late">{t.late}</option>
            <option value="absent">{t.absent}</option>
            <option value="early_leave">{t.early_leave}</option>
          </select>
        </div>
        <button type="button" onClick={() => downloadCsv('attendance-report.csv', records)} className="px-3.5 py-2 bg-white border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
          <Download className="w-4 h-4" /> {t.exportCsv}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#F5F8FC] text-xs text-slate-600">
            <tr>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المدرب' : 'Coach'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المسبح' : 'Location'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'التاريخ والوقت' : 'Date & Shift'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحضور / الانصراف' : 'In / Out'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المسافة / الدقة' : 'Dist / Acc'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              {isAdmin && <th className="text-end px-4 py-3">{lang === 'ar' ? 'تدقيق' : 'Audit'}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((r) => (
              <tr key={String(r.id)} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-semibold">{localizedText(lang, String(r.coach_name), String(r.coach_name_ar))}</td>
                <td className="px-4 py-3 text-xs">{localizedText(lang, String(r.location_name), String(r.location_name_ar))}</td>
                <td className="px-4 py-3 font-mono-num text-xs">{String(r.attendance_date)} · {String(r.scheduled_start)}-{String(r.scheduled_end)}</td>
                <td className="px-4 py-3 font-mono-num text-xs">
                  {r.checkin_at ? String(r.checkin_at).slice(11, 16) : '—'} / {r.checkout_at ? String(r.checkout_at).slice(11, 16) : '—'}
                </td>
                <td className="px-4 py-3 font-mono-num text-xs">
                  {r.checkin_distance_meters !== null ? `${r.checkin_distance_meters}m (±${r.checkin_accuracy}m)` : '—'}
                </td>
                <td className="px-4 py-3"><StatusLabel status={String(r.status)} /></td>
                {isAdmin && (
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => { setOverrideRow(r); setOverrideStatus(String(r.status)); }} className="p-1.5 text-[#087EA4] hover:bg-slate-100 rounded" title={t.manualOverride}>
                        <SlidersHorizontal className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => viewAudit(Number(r.id))} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded" title={t.auditHistory}>
                        <History className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={Boolean(overrideRow)} onClose={() => setOverrideRow(null)} title={t.manualOverride} maxWidth="max-w-md">
        <form onSubmit={handleOverride} className="space-y-4">
          <select value={overrideStatus} onChange={(e) => setOverrideStatus(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="present">{t.present}</option>
            <option value="late">{t.late}</option>
            <option value="absent">{t.absent}</option>
            <option value="early_leave">{t.early_leave}</option>
            <option value="pending_review">{t.pending_review}</option>
            <option value="rejected">{t.rejected}</option>
          </select>
          <textarea required rows={3} placeholder={t.reason} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <button type="submit" className="w-full py-2.5 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
        </form>
      </Modal>

      <Modal open={auditModalOpen} onClose={() => setAuditModalOpen(false)} title={t.auditHistory}>
        {auditLogs.length === 0 ? <EmptyState title={t.noData} /> : (
          <div className="space-y-3">
            {auditLogs.map((l) => (
              <div key={String(l.id)} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                <div className="font-bold">{String(l.old_status)} → {String(l.new_status)}</div>
                <div className="text-slate-600">{t.reason}: {String(l.reason)}</div>
                <div className="text-slate-400 font-mono-num">{localizedText(lang, String(l.modified_by_name), String(l.modified_by_name_ar))} · {String(l.created_at)}</div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};

// ==================== GLOBAL GRACE & GPS SETTINGS ====================
export const AttendanceSettingsManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [form, setForm] = useState({ grace_period_minutes: 15, early_checkin_minutes: 30, max_gps_accuracy_meters: 150 });

  useEffect(() => {
    apiFetch<typeof form>('/api/v1/attendance/settings').then((d) => {
      if (d) setForm({
        grace_period_minutes: d.grace_period_minutes,
        early_checkin_minutes: d.early_checkin_minutes,
        max_gps_accuracy_meters: d.max_gps_accuracy_meters,
      });
    });
  }, [apiFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/v1/attendance/settings', { method: 'PUT', body: JSON.stringify(form) });
    notify(lang === 'ar' ? 'تم حفظ إعدادات السماح والـ GPS' : 'Grace period & GPS settings saved', 'success');
  };

  return (
    <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
      <h3 className="text-base font-bold text-[#0B1F3A]">{t.dashSettings}</h3>
      <p className="text-xs text-slate-600">
        {lang === 'ar'
          ? 'أولوية تطبيق القواعد: إعداد الحصة ← إعداد المدرب ← الإعداد العام.'
          : 'Rule precedence: Schedule Setting → Coach Setting → Global Setting.'}
      </p>
      <div>
        <label className="block text-xs font-semibold mb-1">{t.gracePeriod} ({t.minutes})</label>
        <input type="number" min="0" value={form.grace_period_minutes} onChange={(e) => setForm({ ...form, grace_period_minutes: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
      </div>
      <div>
        <label className="block text-xs font-semibold mb-1">{t.earlyWindow} ({t.minutes})</label>
        <input type="number" min="0" value={form.early_checkin_minutes} onChange={(e) => setForm({ ...form, early_checkin_minutes: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
      </div>
      <div>
        <label className="block text-xs font-semibold mb-1">{lang === 'ar' ? 'الحد الأقصى لدقة الـ GPS المسموح (متر)' : 'Max Allowed GPS Accuracy (meters)'}</label>
        <input type="number" min="20" value={form.max_gps_accuracy_meters} onChange={(e) => setForm({ ...form, max_gps_accuracy_meters: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono-num" />
      </div>
      <button type="submit" className="px-5 py-2.5 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
    </form>
  );
};
