import React, { useEffect, useState } from 'react';
import { Navigation, MapPin, CheckCircle2, Clock, Award, Play, BookOpen } from 'lucide-react';
import { useApp, localizedText } from '../../context/AppContext';
import { EmptyState, LoadingSkeleton, StatusLabel } from '../ui/Common';
import { LocationMap } from '../maps/LocationMap';

// ==================== COACH GPS ATTENDANCE & OVERVIEW ====================
export const CoachDashboardView: React.FC<{ section: 'overview' | 'gps_checkin' }> = ({ section }) => {
  const { apiFetch, lang, t, notify } = useApp();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [coachPos, setCoachPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await apiFetch('/api/v1/dashboard/coach'));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to load coach dashboard', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const acquireGps = (): Promise<{ latitude: number; longitude: number; accuracy: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error(lang === 'ar' ? 'المتصفح لا يدعم تحديد الموقع الجغرافي GPS' : 'Browser Geolocation is not supported'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          };
          setCoachPos({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
          setGpsError(null);
          resolve(coords);
        },
        (err) => {
          const msg =
            err.code === 1
              ? lang === 'ar'
                ? 'تم رفض إذن الوصول للموقع الجغرافي (GPS). يرجى تفعيل الموقع من إعدادات المتصفح.'
                : 'GPS permission denied. Please allow location access to check in.'
              : lang === 'ar'
              ? 'تعذر الحصول على إشارة GPS دقيقة حالياً.'
              : 'Unable to acquire accurate GPS signal.';
          setGpsError(msg);
          reject(new Error(msg));
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  };

  const handleCheckIn = async (session: Record<string, unknown>) => {
    setGpsLoading(true);
    try {
      const gps = await acquireGps();
      await apiFetch('/api/v1/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          schedule_id: session.schedule_id,
          exception_id: session.exception_id,
          ...gps,
        }),
      });
      notify(lang === 'ar' ? 'تم تسجيل الحضور بالـ GPS بنجاح' : 'GPS Check-In recorded successfully', 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Check-in failed', 'error');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleCheckOut = async (attendanceId: number) => {
    setGpsLoading(true);
    try {
      const gps = await acquireGps();
      await apiFetch('/api/v1/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({
          attendance_id: attendanceId,
          ...gps,
        }),
      });
      notify(lang === 'ar' ? 'تم تسجيل الانصراف وحساب المدة بنجاح' : 'GPS Check-Out recorded successfully', 'success');
      await load();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Check-out failed', 'error');
    } finally {
      setGpsLoading(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={6} />;
  if (!data) return <EmptyState title={t.noData} />;

  const todaySessions = (data.today_sessions as Array<Record<string, unknown>>) || [];
  const nextSession = data.next_session as Record<string, unknown> | null;
  const assignedLocations = (data.assigned_locations as Array<Record<string, unknown>>) || [];
  const history = (data.attendance_history as Array<Record<string, unknown>>) || [];
  const announcements = (data.announcements as Array<Record<string, unknown>>) || [];
  const trainees = (data.assigned_trainees as Array<Record<string, unknown>>) || [];

  const mapPoints = assignedLocations.map((l) => ({
    id: Number(l.id),
    name: localizedText(lang, String(l.name), String(l.name_ar)),
    latitude: Number(l.latitude),
    longitude: Number(l.longitude),
    radiusMeters: Number(l.gps_radius_meters),
  }));

  return (
    <div className="space-y-6">
      {/* Next Session Banner */}
      {nextSession && (
        <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#22B8CF] mb-1">
              {lang === 'ar' ? 'الحصة القادمة / الحالية اليوم' : "Today's Expected Pool & Shift"}
            </div>
            <h2 className="text-2xl font-bold mb-1">
              {localizedText(lang, String(nextSession.location_name), String(nextSession.location_name_ar))}
            </h2>
            <div className="text-sm text-slate-300 font-mono-num">
              {String(nextSession.start_time)} - {String(nextSession.end_time)} · {t.gracePeriod}: {String(nextSession.grace_period_minutes)} {t.minutes} · {t.allowedRadius}: {String(nextSession.gps_radius_meters)}m
            </div>
          </div>
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => acquireGps().catch(() => {})}
              disabled={gpsLoading}
              className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2"
            >
              <Navigation className="w-4 h-4 text-[#22B8CF]" />
              <span>{gpsLoading ? t.requestingGps : (lang === 'ar' ? 'تحديث موقعي الحالي (GPS)' : 'Test Current GPS')}</span>
            </button>
          </div>
        </div>
      )}

      {gpsError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
          {gpsError}
        </div>
      )}

      {coachPos && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-mono-num flex flex-wrap gap-4">
          <span>GPS: {coachPos.lat.toFixed(5)}, {coachPos.lng.toFixed(5)}</span>
          <span>{t.gpsAccuracy}: ±{coachPos.accuracy}m</span>
        </div>
      )}

      {/* Today's Sessions Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">
            {lang === 'ar' ? 'حصص اليوم وتسجيل الحضور بالـ GPS' : "Today's Sessions & GPS Attendance"}
          </h3>
          {todaySessions.length === 0 ? (
            <EmptyState title={lang === 'ar' ? 'لا توجد حصص مجدولة لك اليوم' : 'No sessions scheduled for today'} />
          ) : (
            todaySessions.map((s) => {
              const att = s.attendance as Record<string, unknown> | null;
              return (
                <div key={String(s.key)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono-num font-bold text-[#087EA4] mb-1">
                        {String(s.start_time)} - {String(s.end_time)}
                        {Boolean(s.is_exception) && ` · ${lang === 'ar' ? 'استثناء' : 'Exception'}`}
                      </div>
                      <h4 className="font-bold text-[#0B1F3A]">
                        {localizedText(lang, String(s.location_name), String(s.location_name_ar))}
                      </h4>
                      <div className="text-xs text-slate-500 mt-1 font-mono-num">
                        {t.allowedRadius}: {String(s.gps_radius_meters)}m · {t.gracePeriod}: {String(s.grace_period_minutes)}m
                      </div>
                    </div>
                    {att && <StatusLabel status={String(att.status)} />}
                  </div>

                  {Boolean(s.is_cancelled) ? (
                    <div className="text-xs text-red-700 font-semibold">{lang === 'ar' ? 'تم إلغاء هذه الحصة' : 'Session Cancelled'}</div>
                  ) : !att ? (
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={() => handleCheckIn(s)}
                      className="w-full py-2.5 bg-[#087EA4] hover:bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>{gpsLoading ? t.requestingGps : t.checkInGps}</span>
                    </button>
                  ) : !att.checkout_at ? (
                    <div className="space-y-3">
                      <div className="text-xs text-slate-600 font-mono-num">
                        {lang === 'ar' ? 'تم تسجيل الدخول:' : 'Checked in:'} {String(att.checkin_at).slice(11, 16)} · {t.distanceFromPool}: {String(att.checkin_distance_meters)}m
                      </div>
                      <button
                        type="button"
                        disabled={gpsLoading}
                        onClick={() => handleCheckOut(Number(att.id))}
                        className="w-full py-2.5 bg-[#0B1F3A] hover:bg-[#087EA4] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                      >
                        <Clock className="w-4 h-4" />
                        <span>{gpsLoading ? t.requestingGps : t.checkOutGps}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-700 font-semibold font-mono-num flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {String(att.checkin_at).slice(11, 16)} → {String(att.checkout_at).slice(11, 16)} ({String(att.duration_minutes)} {t.minutes})
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-4">
          <h3 className="text-base font-bold text-[#0B1F3A]">
            {lang === 'ar' ? 'المسابح المعينة لك على الخريطة' : 'Your Assigned Pool Perimeters'}
          </h3>
          <LocationMap
            locations={mapPoints}
            coachPosition={coachPos ? { lat: coachPos.lat, lng: coachPos.lng, label: 'Your GPS Position' } : null}
            heightClass="h-80"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {assignedLocations.map((l) => (
              <div key={String(l.id)} className="bg-white border border-slate-200 rounded-xl p-3 text-xs">
                <div className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#087EA4]" />
                  <span>{localizedText(lang, String(l.name), String(l.name_ar))}</span>
                </div>
                <div className="text-slate-500 mt-1 font-mono-num">{String(l.code)} · {String(l.gps_radius_meters)}m</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {section === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Coach Announcements */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-sm text-[#0B1F3A]">{lang === 'ar' ? 'تعميمات الإدارة' : 'Academy Announcements'}</h3>
            {announcements.map((a) => (
              <div key={String(a.id)} className="p-3 rounded-lg bg-[#F5F8FC] border border-slate-200 text-xs">
                <div className="font-bold text-[#0B1F3A]">{localizedText(lang, String(a.title), String(a.title_ar))}</div>
                <p className="text-slate-600 mt-1">{localizedText(lang, String(a.content), String(a.content_ar))}</p>
              </div>
            ))}
          </div>

          {/* Assigned Trainees & Recent Attendance */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-sm text-[#0B1F3A]">{lang === 'ar' ? 'المتدربون في دوراتك' : 'Assigned Trainees'}</h3>
            {trainees.length === 0 ? <EmptyState title={t.noData} /> : (
              <div className="divide-y divide-slate-100 text-xs">
                {trainees.map((tr) => (
                  <div key={String(tr.id)} className="py-2.5 flex justify-between">
                    <span className="font-semibold">{localizedText(lang, String(tr.full_name), String(tr.full_name_ar))}</span>
                    <span className="text-slate-500">{localizedText(lang, String(tr.course_title), String(tr.course_title_ar))}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="pt-3 border-t border-slate-200 text-xs text-slate-500 font-mono-num">
              {lang === 'ar' ? 'سجلات الحضور المسجلة:' : 'Recent attendance logs:'} {history.length}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== TRAINEE DASHBOARD ====================
export const TraineeDashboardView: React.FC<{ section: 'overview' | 'my_courses' | 'my_events' }> = ({ section }) => {
  const { apiFetch, lang, t, notify } = useApp();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCourseLessons, setActiveCourseLessons] = useState<{ courseId: number; lessons: Array<Record<string, unknown>>; completedIds: number[] } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await apiFetch('/api/v1/dashboard/trainee'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const openLessons = async (courseId: number) => {
    const res = await apiFetch<{ lessons: Array<Record<string, unknown>>; completed_lesson_ids: number[] }>(`/api/v1/courses/${courseId}`);
    setActiveCourseLessons({ courseId, lessons: res.lessons, completedIds: res.completed_lesson_ids });
  };

  const completeLesson = async (courseId: number, lessonId: number) => {
    const res = await apiFetch<{ certificate_code: string | null }>(`/api/v1/courses/${courseId}/lessons/${lessonId}/complete`, { method: 'POST' });
    if (res.certificate_code) {
      notify(lang === 'ar' ? `تهانينا! تم إصدار الشهادة: ${res.certificate_code}` : `Certificate issued: ${res.certificate_code}`, 'success');
    } else {
      notify(lang === 'ar' ? 'تم تسجيل إتمام الدرس' : 'Lesson marked completed', 'success');
    }
    await openLessons(courseId);
    await load();
  };

  if (loading) return <LoadingSkeleton rows={5} />;
  if (!data) return <EmptyState title={t.noData} />;

  const enrollments = (data.enrollments as Array<Record<string, unknown>>) || [];
  const videos = (data.videos as Array<Record<string, unknown>>) || [];
  const eventRegs = (data.event_registrations as Array<Record<string, unknown>>) || [];
  const upcomingEvents = (data.upcoming_events as Array<Record<string, unknown>>) || [];
  const announcements = (data.announcements as Array<Record<string, unknown>>) || [];
  const certificates = (data.certificates as Array<Record<string, unknown>>) || [];

  return (
    <div className="space-y-6">
      {(section === 'overview' || section === 'my_courses') && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-[#0B1F3A]">{t.dashMyCourses}</h2>
          {enrollments.length === 0 ? (
            <EmptyState title={lang === 'ar' ? 'لم تشترك في أي دورة تدريبية بعد' : 'Not enrolled in any courses yet'} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enrollments.map((en) => {
                const total = Math.max(1, Number(en.total_lessons || 1));
                const done = Number(en.completed_lessons || 0);
                const pct = Math.round((done / total) * 100);
                return (
                  <div key={String(en.id)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h3 className="font-bold text-[#0B1F3A]">{localizedText(lang, String(en.title), String(en.title_ar))}</h3>
                        <div className="text-xs text-slate-500">{localizedText(lang, String(en.coach_name), String(en.coach_name_ar))}</div>
                      </div>
                      <StatusLabel status={String(en.status)} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-mono-num">
                        <span>{done}/{total} {t.lessons}</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#087EA4] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <button type="button" onClick={() => openLessons(Number(en.course_id))} className="text-xs font-semibold text-[#087EA4] inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{t.courseSyllabus}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {activeCourseLessons && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-sm">{t.courseSyllabus}</h3>
                <button type="button" onClick={() => setActiveCourseLessons(null)} className="text-xs text-slate-500">{t.cancel}</button>
              </div>
              <div className="divide-y divide-slate-100">
                {activeCourseLessons.lessons.map((l) => {
                  const done = activeCourseLessons.completedIds.includes(Number(l.id));
                  return (
                    <div key={String(l.id)} className="py-3 flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">{localizedText(lang, String(l.title), String(l.title_ar))}</span>
                      {done ? (
                        <span className="text-xs font-bold text-emerald-700">{t.completed}</span>
                      ) : (
                        <button type="button" onClick={() => completeLesson(activeCourseLessons.courseId, Number(l.id))} className="px-3 py-1 bg-[#087EA4] text-white text-xs font-semibold rounded-lg">
                          {t.markComplete}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {videos.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-bold text-sm text-[#0B1F3A]">{lang === 'ar' ? 'فيديوهاتي المصرح بها' : 'My Authorized Videos'}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {videos.map((v) => (
                  <a
                    key={String(v.id)}
                    href={String(v.video_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="p-3 rounded-lg border border-slate-200 hover:border-[#087EA4] flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold truncate">{localizedText(lang, String(v.title), String(v.title_ar))}</span>
                    <Play className="w-4 h-4 text-[#087EA4] shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {(section === 'overview' || section === 'my_events') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-bold text-sm text-[#0B1F3A]">{t.dashMyEvents}</h3>
            {eventRegs.map((er) => (
              <div key={String(er.id)} className="p-3 rounded-lg bg-[#F5F8FC] border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold">{localizedText(lang, String(er.event_title), String(er.event_title_ar))}</div>
                  <div className="text-slate-500 font-mono-num">{String(er.start_date)}</div>
                </div>
                <StatusLabel status={String(er.status)} />
              </div>
            ))}
            {upcomingEvents.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-semibold text-slate-500">{t.eventsTitle}</div>
                {upcomingEvents.map((ev) => (
                  <div key={String(ev.id)} className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{localizedText(lang, String(ev.title), String(ev.title_ar))}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/v1/events/${ev.id}/register`, { method: 'POST', body: JSON.stringify({}) });
                          notify(t.registeredEvent, 'success');
                          load();
                        } catch (err: unknown) {
                          notify(err instanceof Error ? err.message : 'Failed', 'error');
                        }
                      }}
                      className="text-[#087EA4] font-semibold"
                    >
                      {t.registerEvent}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-bold text-sm text-[#0B1F3A]">{lang === 'ar' ? 'شهاداتي' : 'Certificates'}</h3>
              {certificates.length === 0 ? (
                <p className="text-xs text-slate-500">{lang === 'ar' ? 'أكمل جميع دروس الدورة لإصدار الشهادة تلقائياً.' : 'Complete all course lessons to earn your certificate.'}</p>
              ) : (
                certificates.map((cert) => (
                  <div key={String(cert.id)} className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-700" />
                      <span className="font-bold">{localizedText(lang, String(cert.title), String(cert.title_ar))}</span>
                    </div>
                    <span className="font-mono-num font-bold text-emerald-800">{String(cert.certificate_code)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="font-bold text-sm text-[#0B1F3A]">{lang === 'ar' ? 'إعلانات الأكاديمية' : 'Announcements'}</h3>
              {announcements.map((a) => (
                <div key={String(a.id)} className="p-3 rounded-lg bg-[#F5F8FC] text-xs">
                  <div className="font-bold">{localizedText(lang, String(a.title), String(a.title_ar))}</div>
                  <p className="text-slate-600 mt-0.5">{localizedText(lang, String(a.content), String(a.content_ar))}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
