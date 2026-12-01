import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Upload, Check, X as XIcon } from 'lucide-react';
import { useApp, localizedText } from '../../context/AppContext';
import { EmptyState, ImageWithFallback, Modal, StatusLabel } from '../ui/Common';

// ==================== TRAINEES MANAGER ====================
export const TraineesManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [trainees, setTrainees] = useState<Array<Record<string, unknown>>>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    full_name: '', full_name_ar: '', email: '', phone: '', category: 'child',
    gender: 'male', date_of_birth: '', address: '', guardian_name: '', guardian_phone: '', emergency_contact: '',
  });

  const load = async () => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (catFilter) qs.set('category', catFilter);
    setTrainees(await apiFetch(`/api/v1/trainees?${qs.toString()}`));
  };
  useEffect(() => { load(); }, [search, catFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/trainees', { method: 'POST', body: JSON.stringify(form) });
      setModalOpen(false);
      notify(lang === 'ar' ? 'تم تسجيل المتدرب بنجاح' : 'Trainee added', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input type="search" placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} className="px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm" />
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm">
            <option value="">{t.all}</option>
            <option value="child">{t.child}</option>
            <option value="adult">{t.adult}</option>
          </select>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> {t.create}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#F5F8FC] text-xs text-slate-600">
            <tr>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المتدرب' : 'Trainee'}</th>
              <th className="text-start px-4 py-3">{t.category}</th>
              <th className="text-start px-4 py-3">{t.phone}</th>
              <th className="text-start px-4 py-3">{t.guardianName}</th>
              <th className="text-start px-4 py-3">{t.navCourses}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
              <th className="text-end px-4 py-3">{t.delete}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trainees.map((tr) => (
              <tr key={String(tr.id)}>
                <td className="px-4 py-3">
                  <div className="font-bold text-[#0B1F3A]">{localizedText(lang, String(tr.full_name), String(tr.full_name_ar))}</div>
                  <div className="text-xs text-slate-500">{String(tr.email)}</div>
                </td>
                <td className="px-4 py-3 text-xs">{tr.category === 'child' ? t.child : t.adult}</td>
                <td className="px-4 py-3 font-mono-num text-xs">{String(tr.phone)}</td>
                <td className="px-4 py-3 text-xs">{tr.guardian_name ? `${tr.guardian_name} (${tr.guardian_phone})` : '—'}</td>
                <td className="px-4 py-3 font-mono-num text-xs">{String(tr.courses_count || 0)}</td>
                <td className="px-4 py-3"><StatusLabel status={String(tr.status)} /></td>
                <td className="px-4 py-3 text-end">
                  <button type="button" onClick={async () => { await apiFetch(`/api/v1/trainees/${tr.id}`, { method: 'DELETE' }); load(); }} className="text-red-600 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.create}>
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder={t.fullNameEn} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required placeholder={t.fullNameAr} value={form.full_name_ar} onChange={(e) => setForm({ ...form, full_name_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required type="email" placeholder={t.email} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required placeholder={t.phone} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="child">{t.child}</option>
            <option value="adult">{t.adult}</option>
          </select>
          <input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          {form.category === 'child' && (
            <>
              <input placeholder={t.guardianName} value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
              <input placeholder={t.guardianPhone} value={form.guardian_phone} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            </>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ==================== COURSES & LESSONS MANAGER ====================
export const CoursesManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [courses, setCourses] = useState<Array<Record<string, unknown>>>([]);
  const [coaches, setCoaches] = useState<Array<Record<string, unknown>>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [lessonCourseId, setLessonCourseId] = useState<number | null>(null);
  const [form, setForm] = useState({
    title: '', title_ar: '', description: '', description_ar: '', level: 'beginner',
    category: 'Freestyle', coach_id: '', duration_hours: 12, price: 1200, status: 'published',
  });
  const [lessonForm, setLessonForm] = useState({ title: '', title_ar: '', lesson_order: 1, duration_minutes: 45, pdf_url: '' });

  const load = async () => {
    const [cr, co] = await Promise.all([
      apiFetch<Array<Record<string, unknown>>>('/api/v1/courses'),
      apiFetch<Array<Record<string, unknown>>>('/api/v1/coaches'),
    ]);
    setCourses(cr);
    setCoaches(co);
  };
  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/courses', { method: 'POST', body: JSON.stringify(form) });
      setModalOpen(false);
      notify(lang === 'ar' ? 'تم إنشاء الدورة التدريبية' : 'Course created', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonCourseId) return;
    await apiFetch(`/api/v1/courses/${lessonCourseId}/lessons`, { method: 'POST', body: JSON.stringify(lessonForm) });
    setLessonCourseId(null);
    notify(lang === 'ar' ? 'تمت إضافة الدرس' : 'Lesson added', 'success');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => setModalOpen(true)} className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> {t.create}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {courses.map((c) => (
          <div key={String(c.id)} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-[#087EA4] font-semibold">{String(t[c.level as keyof typeof t] || c.level)}</span>
                <StatusLabel status={String(c.status)} />
              </div>
              <h3 className="font-bold text-lg text-[#0B1F3A]">{localizedText(lang, String(c.title), String(c.title_ar))}</h3>
              <p className="text-xs text-slate-500 mt-1">
                {localizedText(lang, String(c.coach_name), String(c.coach_name_ar))} · {String(c.actual_lessons_count || 0)} {t.lessons} · {String(c.enrolled_count || 0)} {lang === 'ar' ? 'مشترك' : 'enrolled'}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={async () => {
                  const next = c.status === 'published' ? 'draft' : 'published';
                  await apiFetch(`/api/v1/courses/${c.id}`, { method: 'PUT', body: JSON.stringify({ status: next }) });
                  load();
                }}
                className="font-semibold text-[#087EA4]"
              >
                {c.status === 'published' ? (lang === 'ar' ? 'إلغاء النشر' : 'Unpublish') : (lang === 'ar' ? 'نشر الدورة' : 'Publish')}
              </button>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setLessonCourseId(Number(c.id))} className="font-semibold text-[#0B1F3A]">
                  + {lang === 'ar' ? 'إضافة درس' : 'Add Lesson'}
                </button>
                <button type="button" onClick={async () => { await apiFetch(`/api/v1/courses/${c.id}`, { method: 'DELETE' }); load(); }} className="text-red-600">
                  {t.delete}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t.create}>
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Title (EN)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required placeholder="العنوان (AR)" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <select required value={form.coach_id} onChange={(e) => setForm({ ...form, coach_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{lang === 'ar' ? 'المدرب' : 'Coach'}</option>
            {coaches.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.full_name), String(c.full_name_ar))}</option>)}
          </select>
          <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="beginner">{t.beginner}</option>
            <option value="intermediate">{t.intermediate}</option>
            <option value="advanced">{t.advanced}</option>
            <option value="professional">{t.professional}</option>
            <option value="competitive">{t.competitive}</option>
          </select>
          <input type="number" placeholder="Duration (hrs)" value={form.duration_hours} onChange={(e) => setForm({ ...form, duration_hours: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input type="number" placeholder="Price (EGP, 0 = Free)" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <textarea placeholder="Description (EN)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-2" />
          <textarea placeholder="الوصف (AR)" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-2" />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg text-sm">{t.cancel}</button>
            <button type="submit" className="px-4 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
          </div>
        </form>
      </Modal>

      <Modal open={lessonCourseId !== null} onClose={() => setLessonCourseId(null)} title={lang === 'ar' ? 'إضافة درس للدورة' : 'Add Course Lesson'} maxWidth="max-w-md">
        <form onSubmit={handleAddLesson} className="space-y-3">
          <input required placeholder="Lesson Title (EN)" value={lessonForm.title} onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <input required placeholder="عنوان الدرس (AR)" value={lessonForm.title_ar} onChange={(e) => setLessonForm({ ...lessonForm, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" placeholder="Order" value={lessonForm.lesson_order} onChange={(e) => setLessonForm({ ...lessonForm, lesson_order: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input type="number" placeholder="Minutes" value={lessonForm.duration_minutes} onChange={(e) => setLessonForm({ ...lessonForm, duration_minutes: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          </div>
          <input placeholder="PDF URL (optional)" value={lessonForm.pdf_url} onChange={(e) => setLessonForm({ ...lessonForm, pdf_url: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
          <button type="submit" className="w-full py-2.5 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.save}</button>
        </form>
      </Modal>
    </div>
  );
};

// ==================== VIDEOS MANAGER ====================
export const VideosManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [videos, setVideos] = useState<Array<Record<string, unknown>>>([]);
  const [courses, setCourses] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({
    title: '', title_ar: '', video_url: '', provider: 'youtube',
    category: 'Freestyle', course_id: '', visibility: 'public',
  });

  const load = async () => {
    const [v, c] = await Promise.all([apiFetch('/api/v1/videos'), apiFetch('/api/v1/courses')]);
    setVideos(v as Array<Record<string, unknown>>);
    setCourses(c as Array<Record<string, unknown>>);
  };
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/videos', { method: 'POST', body: JSON.stringify(form) });
      setForm({ title: '', title_ar: '', video_url: '', provider: 'youtube', category: 'Freestyle', course_id: '', visibility: 'public' });
      notify(lang === 'ar' ? 'تمت إضافة الفيديو' : 'Video added', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input required placeholder="Video Title (EN)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input required placeholder="العنوان (AR)" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input required type="url" placeholder="YouTube / Vimeo URL" value={form.video_url} onChange={(e) => setForm({ ...form, video_url: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="youtube">YouTube</option>
          <option value="vimeo">Vimeo</option>
        </select>
        <select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="public">{t.publicAccess}</option>
          <option value="course_only">{t.courseOnly}</option>
          <option value="private">Private</option>
        </select>
        <select value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">{lang === 'ar' ? 'بدون دورة محددة' : 'Standalone Video'}</option>
          {courses.map((c) => <option key={String(c.id)} value={String(c.id)}>{localizedText(lang, String(c.title), String(c.title_ar))}</option>)}
        </select>
        <button type="submit" className="sm:col-span-3 py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.create}</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#F5F8FC] text-xs text-slate-600">
            <tr>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الفيديو' : 'Video'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'المزود' : 'Provider'}</th>
              <th className="text-start px-4 py-3">{lang === 'ar' ? 'الصلاحية' : 'Visibility'}</th>
              <th className="text-end px-4 py-3">{t.delete}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {videos.map((v) => (
              <tr key={String(v.id)}>
                <td className="px-4 py-3 font-semibold">{localizedText(lang, String(v.title), String(v.title_ar))}</td>
                <td className="px-4 py-3 uppercase text-xs font-mono-num">{String(v.provider)}</td>
                <td className="px-4 py-3 text-xs">{String(v.visibility)}</td>
                <td className="px-4 py-3 text-end">
                  <button type="button" onClick={async () => { await apiFetch(`/api/v1/videos/${v.id}`, { method: 'DELETE' }); load(); }} className="text-red-600">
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

// ==================== EVENTS & PARTICIPANT APPROVALS ====================
export const EventsManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [registrations, setRegistrations] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({
    title: '', title_ar: '', description: '', description_ar: '', event_type: 'championship',
    start_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    registration_deadline: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    capacity: 60, fee: 250,
  });

  const load = async () => {
    setEvents(await apiFetch('/api/v1/events'));
  };
  useEffect(() => { load(); }, []);

  const openRegs = async (eventId: number) => {
    setSelectedEventId(eventId);
    setRegistrations(await apiFetch(`/api/v1/events/${eventId}/registrations`));
  };

  const handleReview = async (regId: number, status: 'approved' | 'rejected') => {
    await apiFetch(`/api/v1/event-registrations/${regId}/review`, { method: 'PUT', body: JSON.stringify({ status }) });
    if (selectedEventId) openRegs(selectedEventId);
    load();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/v1/events', { method: 'POST', body: JSON.stringify(form) });
    notify(lang === 'ar' ? 'تمت إضافة الفعالية' : 'Event created', 'success');
    load();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input required placeholder="Event Title (EN)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input required placeholder="العنوان (AR)" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <select value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="championship">Championship</option>
          <option value="competition">Competition</option>
          <option value="training_camp">Training Camp</option>
          <option value="workshop">Workshop</option>
        </select>
        <input type="number" placeholder="Capacity" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <input type="date" value={form.registration_deadline} onChange={(e) => setForm({ ...form, registration_deadline: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
        <button type="submit" className="py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.create}</button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {events.map((ev) => (
          <div key={String(ev.id)} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-mono-num text-[#087EA4] mb-1">{String(ev.start_date)} · {String(ev.event_type)}</div>
              <h3 className="font-bold text-lg text-[#0B1F3A]">{localizedText(lang, String(ev.title), String(ev.title_ar))}</h3>
              <p className="text-xs text-slate-600 mt-1">{t.capacity}: {String(ev.registered_count || 0)} / {String(ev.capacity)}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center text-xs">
              <button type="button" onClick={() => openRegs(Number(ev.id))} className="font-semibold text-[#087EA4]">
                {lang === 'ar' ? 'إدارة المشاركين' : 'Manage Participants'}
              </button>
              <StatusLabel status={String(ev.status)} />
            </div>
          </div>
        ))}
      </div>

      <Modal open={selectedEventId !== null} onClose={() => setSelectedEventId(null)} title={lang === 'ar' ? 'قائمة المسجلين في الفعالية' : 'Event Participants'}>
        {registrations.length === 0 ? <EmptyState title={t.noData} /> : (
          <div className="divide-y divide-slate-100">
            {registrations.map((r) => (
              <div key={String(r.id)} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm">{localizedText(lang, String(r.trainee_name), String(r.trainee_name_ar))}</div>
                  <div className="text-xs text-slate-500">{String(r.phone)} · <StatusLabel status={String(r.status)} /></div>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => handleReview(Number(r.id), 'approved')} className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg" title="Approve">
                    <Check className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => handleReview(Number(r.id), 'rejected')} className="p-1.5 bg-red-50 text-red-700 rounded-lg" title="Reject">
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};

// ==================== CMS: ARTICLES, ANNOUNCEMENTS, GALLERY ====================
export const CmsManager: React.FC = () => {
  const { apiFetch, lang, t, notify } = useApp();
  const [tab, setTab] = useState<'articles' | 'announcements' | 'gallery'>('articles');
  const [articles, setArticles] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [galleries, setGalleries] = useState<Array<Record<string, unknown>>>([]);

  const [artForm, setArtForm] = useState({ title: '', title_ar: '', content: '', content_ar: '', is_tip: false });
  const [annForm, setAnnForm] = useState({ title: '', title_ar: '', content: '', content_ar: '', audience: 'all' });
  const [uploadGalleryId, setUploadGalleryId] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');

  const load = async () => {
    const [ar, an, ga] = await Promise.all([
      apiFetch('/api/v1/articles'),
      apiFetch('/api/v1/announcements'),
      apiFetch('/api/v1/galleries'),
    ]);
    setArticles(ar as Array<Record<string, unknown>>);
    setAnnouncements(an as Array<Record<string, unknown>>);
    setGalleries(ga as Array<Record<string, unknown>>);
  };
  useEffect(() => { load(); }, []);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadGalleryId) {
      notify(lang === 'ar' ? 'اختر ألبوماً وصورة أولاً' : 'Select an album and image file', 'error');
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    try {
      const uploaded = await apiFetch<{ url: string }>('/api/v1/upload', { method: 'POST', body: fd });
      await apiFetch(`/api/v1/galleries/${uploadGalleryId}/items`, {
        method: 'POST',
        body: JSON.stringify({ url: uploaded.url, caption: uploadCaption, caption_ar: uploadCaption }),
      });
      setUploadCaption('');
      notify(lang === 'ar' ? 'تم رفع الصورة إلى المعرض بنجاح' : 'Image uploaded to gallery', 'success');
      load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Upload failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg w-fit">
        {(['articles', 'announcements', 'gallery'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md ${tab === k ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'}`}
          >
            {k === 'articles' ? t.articlesTitle : k === 'announcements' ? (lang === 'ar' ? 'الإعلانات' : 'Announcements') : t.galleryTitle}
          </button>
        ))}
      </div>

      {tab === 'articles' ? (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/v1/articles', { method: 'POST', body: JSON.stringify(artForm) });
              setArtForm({ title: '', title_ar: '', content: '', content_ar: '', is_tip: false });
              load();
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <input required placeholder="Article Title (EN)" value={artForm.title} onChange={(e) => setArtForm({ ...artForm, title: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input required placeholder="العنوان (AR)" value={artForm.title_ar} onChange={(e) => setArtForm({ ...artForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <textarea required placeholder="Content (EN)" value={artForm.content} onChange={(e) => setArtForm({ ...artForm, content: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <textarea required placeholder="المحتوى (AR)" value={artForm.content_ar} onChange={(e) => setArtForm({ ...artForm, content_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={artForm.is_tip} onChange={(e) => setArtForm({ ...artForm, is_tip: e.target.checked })} />
              <span>{t.swimmingTips}</span>
            </label>
            <button type="submit" className="py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.create}</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {articles.map((a) => (
              <div key={String(a.id)} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold text-sm">{localizedText(lang, String(a.title), String(a.title_ar))}</div>
                  <div className="text-xs text-slate-500">{Number(a.is_tip) === 1 ? t.swimmingTips : localizedText(lang, String(a.category_name), String(a.category_name_ar))}</div>
                </div>
                <button type="button" onClick={async () => { await apiFetch(`/api/v1/articles/${a.id}`, { method: 'DELETE' }); load(); }} className="text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'announcements' ? (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/v1/announcements', { method: 'POST', body: JSON.stringify(annForm) });
              setAnnForm({ title: '', title_ar: '', content: '', content_ar: '', audience: 'all' });
              load();
            }}
            className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <input required placeholder="Title (EN)" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <input required placeholder="العنوان (AR)" value={annForm.title_ar} onChange={(e) => setAnnForm({ ...annForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm" />
            <select value={annForm.audience} onChange={(e) => setAnnForm({ ...annForm, audience: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
              <option value="all">{t.all}</option>
              <option value="coaches">{t.dashCoaches}</option>
              <option value="trainees">{t.dashTrainees}</option>
            </select>
            <textarea required placeholder="Content (EN)" value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-3" />
            <textarea required placeholder="المحتوى (AR)" value={annForm.content_ar} onChange={(e) => setAnnForm({ ...annForm, content_ar: e.target.value })} className="px-3 py-2 border border-slate-200 rounded-lg text-sm sm:col-span-3" />
            <button type="submit" className="py-2 bg-[#087EA4] text-white font-semibold rounded-lg text-sm">{t.create}</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {announcements.map((an) => (
              <div key={String(an.id)} className="p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm">{localizedText(lang, String(an.title), String(an.title_ar))}</div>
                  <div className="text-xs text-slate-500">{String(an.audience)} · {String(an.publish_date)}</div>
                </div>
                <button type="button" onClick={async () => { await apiFetch(`/api/v1/announcements/${an.id}`, { method: 'DELETE' }); load(); }} className="text-red-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center gap-3">
            <select value={uploadGalleryId} onChange={(e) => setUploadGalleryId(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
              <option value="">{lang === 'ar' ? 'اختر الألبوم' : 'Select Album'}</option>
              {galleries.map((g) => <option key={String(g.id)} value={String(g.id)}>{localizedText(lang, String(g.title), String(g.title_ar))}</option>)}
            </select>
            <input placeholder={lang === 'ar' ? 'وصف الصورة' : 'Image Caption'} value={uploadCaption} onChange={(e) => setUploadCaption(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm flex-1 min-w-48" />
            <label className="px-4 py-2 bg-[#087EA4] text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4" />
              <span>{lang === 'ar' ? 'رفع صورة' : 'Upload Image'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleUploadImage} />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {galleries.flatMap((g) => (g.items as Array<Record<string, unknown>>) || []).map((gi) => (
              <div key={String(gi.id)} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="aspect-4/3"><ImageWithFallback src={String(gi.url)} alt={String(gi.caption || '')} /></div>
                <div className="p-2.5 flex items-center justify-between text-xs">
                  <span className="truncate">{localizedText(lang, String(gi.caption || ''), String(gi.caption_ar || ''))}</span>
                  <button type="button" onClick={async () => { await apiFetch(`/api/v1/gallery-items/${gi.id}`, { method: 'DELETE' }); load(); }} className="text-red-600 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
