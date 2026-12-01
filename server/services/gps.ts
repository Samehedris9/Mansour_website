import type { DatabaseSync } from 'node:sqlite';

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function getEffectiveAttendanceRules(
  db: DatabaseSync,
  coachId: number,
  scheduleId?: number | null
): { gracePeriodMinutes: number; earlyCheckinMinutes: number; maxGpsAccuracyMeters: number } {
  const globalRow = db.prepare('SELECT grace_period_minutes, early_checkin_minutes, max_gps_accuracy_meters FROM attendance_settings WHERE id = 1').get() as
    | { grace_period_minutes: number; early_checkin_minutes: number; max_gps_accuracy_meters: number }
    | undefined;

  const coachRow = db.prepare('SELECT grace_period_minutes, early_checkin_minutes FROM coaches WHERE id = ?').get(coachId) as
    | { grace_period_minutes: number | null; early_checkin_minutes: number | null }
    | undefined;

  const scheduleRow = scheduleId
    ? (db.prepare('SELECT grace_period, early_checkin_window FROM coach_schedules WHERE id = ?').get(scheduleId) as
        | { grace_period: number | null; early_checkin_window: number | null }
        | undefined)
    : undefined;

  const globalGrace = globalRow?.grace_period_minutes ?? 15;
  const globalEarly = globalRow?.early_checkin_minutes ?? 30;
  const maxGpsAccuracyMeters = globalRow?.max_gps_accuracy_meters ?? 150;

  // Priority: Schedule Setting -> Coach Setting -> Global Setting
  const gracePeriodMinutes =
    scheduleRow?.grace_period ?? coachRow?.grace_period_minutes ?? globalGrace;
  const earlyCheckinMinutes =
    scheduleRow?.early_checkin_window ?? coachRow?.early_checkin_minutes ?? globalEarly;

  return { gracePeriodMinutes, earlyCheckinMinutes, maxGpsAccuracyMeters };
}

export interface ResolvedSession {
  key: string;
  schedule_id: number | null;
  exception_id: number | null;
  coach_id: number;
  coach_name: string;
  coach_name_ar: string;
  location_id: number;
  location_name: string;
  location_name_ar: string;
  location_code: string;
  latitude: number;
  longitude: number;
  gps_radius_meters: number;
  session_date: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  grace_period_minutes: number;
  early_checkin_minutes: number;
  is_exception: boolean;
  exception_type: string | null;
  exception_reason: string | null;
  is_cancelled: boolean;
  is_assigned_location: boolean;
  attendance: Record<string, unknown> | null;
}

export function resolveCoachSessionsForDate(
  db: DatabaseSync,
  dateStr: string,
  coachIdFilter?: number | null
): ResolvedSession[] {
  const dateObj = new Date(`${dateStr}T12:00:00`);
  const dow = dateObj.getDay();

  const scheduleSql = `
    SELECT cs.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
           tl.name as location_name, tl.name_ar as location_name_ar, tl.code as location_code,
           tl.latitude, tl.longitude, tl.gps_radius_meters
    FROM coach_schedules cs
    JOIN coaches c ON c.id = cs.coach_id AND c.deleted_at IS NULL AND c.account_status = 'active'
    JOIN training_locations tl ON tl.id = cs.location_id AND tl.deleted_at IS NULL
    WHERE cs.deleted_at IS NULL
      AND cs.status = 'active'
      AND cs.day_of_week = ?
      AND cs.effective_from <= ?
      AND (cs.effective_until IS NULL OR cs.effective_until >= ?)
      ${coachIdFilter ? 'AND cs.coach_id = ?' : ''}
    ORDER BY cs.start_time ASC
  `;
  const schedParams = coachIdFilter ? [dow, dateStr, dateStr, coachIdFilter] : [dow, dateStr, dateStr];
  const recurringRows = db.prepare(scheduleSql).all(...schedParams) as Array<Record<string, unknown>>;

  const excSql = `
    SELECT se.*, tl.name as ov_loc_name, tl.name_ar as ov_loc_name_ar, tl.code as ov_loc_code,
           tl.latitude as ov_lat, tl.longitude as ov_lng, tl.gps_radius_meters as ov_radius,
           c.full_name as coach_name, c.full_name_ar as coach_name_ar
    FROM schedule_exceptions se
    JOIN coaches c ON c.id = se.coach_id AND c.deleted_at IS NULL
    LEFT JOIN training_locations tl ON tl.id = se.override_location_id
    WHERE se.exception_date = ?
    ${coachIdFilter ? 'AND se.coach_id = ?' : ''}
  `;
  const excParams = coachIdFilter ? [dateStr, coachIdFilter] : [dateStr];
  const exceptions = db.prepare(excSql).all(...excParams) as Array<Record<string, unknown>>;

  const excByScheduleId = new Map<number, Record<string, unknown>>();
  const specialExceptions: Array<Record<string, unknown>> = [];
  for (const ex of exceptions) {
    if (ex.schedule_id && ex.exception_type !== 'special') {
      excByScheduleId.set(Number(ex.schedule_id), ex);
    } else if (ex.exception_type === 'special') {
      specialExceptions.push(ex);
    }
  }

  const checkAssigned = db.prepare(`
    SELECT id FROM coach_location_assignments
    WHERE coach_id = ? AND location_id = ? AND is_active = 1
      AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)
    LIMIT 1
  `);

  const getAttBySched = db.prepare(`
    SELECT * FROM coach_attendance
    WHERE coach_id = ? AND attendance_date = ? AND schedule_id = ?
    LIMIT 1
  `);
  const getAttByExc = db.prepare(`
    SELECT * FROM coach_attendance
    WHERE coach_id = ? AND attendance_date = ? AND exception_id = ?
    LIMIT 1
  `);

  const resolved: ResolvedSession[] = [];

  for (const s of recurringRows) {
    const schedId = Number(s.id);
    const coachId = Number(s.coach_id);
    const ex = excByScheduleId.get(schedId);

    const isCancelled = ex?.exception_type === 'cancel';
    const locationId = Number(ex?.override_location_id ?? s.location_id);
    const locationName = String(ex?.override_location_id ? ex.ov_loc_name : s.location_name);
    const locationNameAr = String(ex?.override_location_id ? ex.ov_loc_name_ar : s.location_name_ar);
    const locationCode = String(ex?.override_location_id ? ex.ov_loc_code : s.location_code);
    const latitude = Number(ex?.override_location_id ? ex.ov_lat : s.latitude);
    const longitude = Number(ex?.override_location_id ? ex.ov_lng : s.longitude);
    const radius = Number(ex?.override_location_id ? ex.ov_radius : s.gps_radius_meters);
    const startTime = String(ex?.override_start_time ?? s.start_time);
    const endTime = String(ex?.override_end_time ?? s.end_time);

    const rules = getEffectiveAttendanceRules(db, coachId, schedId);
    const assigned = Boolean(checkAssigned.get(coachId, locationId, dateStr, dateStr));
    const attendance = (getAttBySched.get(coachId, dateStr, schedId) as Record<string, unknown> | undefined) ?? null;

    resolved.push({
      key: `sched-${schedId}`,
      schedule_id: schedId,
      exception_id: ex ? Number(ex.id) : null,
      coach_id: coachId,
      coach_name: String(s.coach_name),
      coach_name_ar: String(s.coach_name_ar),
      location_id: locationId,
      location_name: locationName,
      location_name_ar: locationNameAr,
      location_code: locationCode,
      latitude,
      longitude,
      gps_radius_meters: radius,
      session_date: dateStr,
      day_of_week: dow,
      start_time: startTime,
      end_time: endTime,
      grace_period_minutes: rules.gracePeriodMinutes,
      early_checkin_minutes: rules.earlyCheckinMinutes,
      is_exception: Boolean(ex),
      exception_type: ex ? String(ex.exception_type) : null,
      exception_reason: ex?.reason ? String(ex.reason) : null,
      is_cancelled: isCancelled,
      is_assigned_location: assigned,
      attendance,
    });
  }

  for (const ex of specialExceptions) {
    if (!ex.override_location_id || !ex.override_start_time || !ex.override_end_time) continue;
    const coachId = Number(ex.coach_id);
    const excId = Number(ex.id);
    const locationId = Number(ex.override_location_id);
    const rules = getEffectiveAttendanceRules(db, coachId, null);
    const assigned = Boolean(checkAssigned.get(coachId, locationId, dateStr, dateStr));
    const attendance = (getAttByExc.get(coachId, dateStr, excId) as Record<string, unknown> | undefined) ?? null;

    resolved.push({
      key: `exc-${excId}`,
      schedule_id: null,
      exception_id: excId,
      coach_id: coachId,
      coach_name: String(ex.coach_name),
      coach_name_ar: String(ex.coach_name_ar),
      location_id: locationId,
      location_name: String(ex.ov_loc_name),
      location_name_ar: String(ex.ov_loc_name_ar),
      location_code: String(ex.ov_loc_code),
      latitude: Number(ex.ov_lat),
      longitude: Number(ex.ov_lng),
      gps_radius_meters: Number(ex.ov_radius),
      session_date: dateStr,
      day_of_week: dow,
      start_time: String(ex.override_start_time),
      end_time: String(ex.override_end_time),
      grace_period_minutes: rules.gracePeriodMinutes,
      early_checkin_minutes: rules.earlyCheckinMinutes,
      is_exception: true,
      exception_type: 'special',
      exception_reason: ex.reason ? String(ex.reason) : null,
      is_cancelled: false,
      is_assigned_location: assigned,
      attendance,
    });
  }

  return resolved.sort((a, b) => a.start_time.localeCompare(b.start_time));
}

export function formatLocalDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function markExpiredSessionsAbsent(db: DatabaseSync, now: Date = new Date()): number {
  const todayStr = formatLocalDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sessions = resolveCoachSessionsForDate(db, todayStr, null);

  let marked = 0;
  const insertAbsent = db.prepare(`
    INSERT INTO coach_attendance (
      coach_id, schedule_id, exception_id, location_id, attendance_date,
      scheduled_start, scheduled_end, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'absent', 'Automatically marked absent after session window expired')
  `);

  for (const s of sessions) {
    if (s.is_cancelled || s.attendance) continue;
    const endMins = timeToMinutes(s.end_time);
    // Do NOT mark a coach absent before the attendance window has expired
    if (nowMinutes > endMins) {
      insertAbsent.run(
        s.coach_id,
        s.schedule_id,
        s.exception_id,
        s.location_id,
        todayStr,
        s.start_time,
        s.end_time
      );
      marked++;
    }
  }
  return marked;
}
