import { Router } from 'express';
import bcrypt from 'bcryptjs';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { withTransaction } from '../db.ts';
import {
  type AuthRequest,
  requireAuth,
  requireRoles,
  signAuthToken,
  createRateLimiter,
  loadUserFromDb,
} from '../middleware/auth.ts';
import {
  formatLocalDate,
  getEffectiveAttendanceRules,
  haversineMeters,
  markExpiredSessionsAbsent,
  resolveCoachSessionsForDate,
  timeToMinutes,
} from '../services/gps.ts';

export function createCoreRouter(db: DatabaseSync): Router {
  const router = Router();
  const authLimiter = createRateLimiter(30, 15 * 60 * 1000);
  const auth = requireAuth(db);
  const adminOnly = requireRoles('super_admin', 'head_coach');

  // ==================== AUTH ====================
  router.post('/auth/login', authLimiter, (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(422).json({ success: false, message: 'Email and password are required', message_ar: 'البريد الإلكتروني وكلمة المرور مطلوبان' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const userRow = db.prepare(`
      SELECT u.*, r.slug as role_slug
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE LOWER(u.email) = ? AND u.deleted_at IS NULL
    `).get(cleanEmail) as (Record<string, unknown> & { id: number; password_hash: string; status: string; role_slug: string }) | undefined;

    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      res.status(401).json({ success: false, message: 'Invalid credentials', message_ar: 'بيانات الدخول غير صحيحة' });
      return;
    }
    if (userRow.status !== 'active') {
      res.status(403).json({ success: false, message: 'Account is inactive', message_ar: 'الحساب غير نشط، تواصل مع الإدارة' });
      return;
    }

    const token = signAuthToken(userRow.id, userRow.role_slug);
    const profile = loadUserFromDb(db, userRow.id);
    db.prepare('INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userRow.id, 'login', 'user', userRow.id, 'User signed in', req.ip || null);

    res.json({ success: true, data: { token, user: profile } });
  });

  router.post('/auth/register', authLimiter, (req, res) => {
    const { full_name, full_name_ar, email, password, phone, date_of_birth, gender, category, guardian_name, guardian_phone } = req.body ?? {};
    if (!full_name || !email || !password || !phone || String(password).length < 6) {
      res.status(422).json({
        success: false,
        message: 'Name, valid email, phone, and password (min 6 chars) are required',
        message_ar: 'الاسم والبريد الإلكتروني والهاتف وكلمة المرور (6 أحرف على الأقل) مطلوبة',
      });
      return;
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (exists) {
      res.status(409).json({ success: false, message: 'Email already registered', message_ar: 'البريد الإلكتروني مسجل بالفعل' });
      return;
    }

    const traineeRole = db.prepare("SELECT id FROM roles WHERE slug = 'trainee'").get() as { id: number };
    const hash = bcrypt.hashSync(String(password), 10);

    const userId = withTransaction(db, () => {
      const uRes = db.prepare(`
        INSERT INTO users (role_id, full_name, full_name_ar, email, password_hash, phone, status, preferred_lang)
        VALUES (?, ?, ?, ?, ?, ?, 'active', 'ar')
      `).run(traineeRole.id, String(full_name).trim(), String(full_name_ar || full_name).trim(), cleanEmail, hash, String(phone).trim());
      const uid = Number(uRes.lastInsertRowid);

      const cat = category === 'child' ? 'child' : 'adult';
      const tRes = db.prepare(`
        INSERT INTO trainees (user_id, full_name, full_name_ar, date_of_birth, gender, phone, email, category, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
      `).run(uid, String(full_name).trim(), String(full_name_ar || full_name).trim(), date_of_birth || null, gender === 'female' ? 'female' : 'male', String(phone).trim(), cleanEmail, cat);
      const tid = Number(tRes.lastInsertRowid);

      if (cat === 'child' && guardian_name && guardian_phone) {
        db.prepare('INSERT INTO trainee_guardians (trainee_id, guardian_name, guardian_phone, relationship) VALUES (?, ?, ?, ?)')
          .run(tid, String(guardian_name).trim(), String(guardian_phone).trim(), 'parent');
      }
      return uid;
    });

    const token = signAuthToken(userId, 'trainee');
    const profile = loadUserFromDb(db, userId);
    res.status(201).json({ success: true, data: { token, user: profile } });
  });

  router.post('/auth/logout', auth, (req: AuthRequest, res) => {
    db.prepare('INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)')
      .run(req.authUser!.id, 'logout', 'user', req.authUser!.id, 'User signed out', req.ip || null);
    res.json({ success: true, message: 'Logged out', message_ar: 'تم تسجيل الخروج بنجاح' });
  });

  router.get('/auth/me', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    const unread = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as { c: number }).c;
    const coach = user.coach_id ? db.prepare('SELECT * FROM coaches WHERE id = ?').get(user.coach_id) : null;
    const trainee = user.trainee_id ? db.prepare('SELECT * FROM trainees WHERE id = ?').get(user.trainee_id) : null;
    res.json({ success: true, data: { user, coach, trainee, unread_notifications: unread } });
  });

  router.put('/auth/language', auth, (req: AuthRequest, res) => {
    const lang = req.body?.preferred_lang === 'en' ? 'en' : 'ar';
    db.prepare('UPDATE users SET preferred_lang = ?, updated_at = datetime(\'now\') WHERE id = ?').run(lang, req.authUser!.id);
    res.json({ success: true, data: { preferred_lang: lang } });
  });

  // ==================== DASHBOARDS ====================
  router.get('/dashboard/admin', auth, adminOnly, (_req, res) => {
    markExpiredSessionsAbsent(db);
    const today = formatLocalDate();

    const totalCoaches = (db.prepare('SELECT COUNT(*) as c FROM coaches WHERE deleted_at IS NULL').get() as { c: number }).c;
    const activeCoaches = (db.prepare("SELECT COUNT(*) as c FROM coaches WHERE deleted_at IS NULL AND account_status = 'active'").get() as { c: number }).c;
    const totalTrainees = (db.prepare('SELECT COUNT(*) as c FROM trainees WHERE deleted_at IS NULL').get() as { c: number }).c;
    const totalCourses = (db.prepare('SELECT COUNT(*) as c FROM courses WHERE deleted_at IS NULL').get() as { c: number }).c;
    const publishedVideos = (db.prepare("SELECT COUNT(*) as c FROM course_videos WHERE status = 'published'").get() as { c: number }).c;
    const upcomingEvents = (db.prepare("SELECT COUNT(*) as c FROM events WHERE status IN ('upcoming', 'ongoing') AND is_published = 1").get() as { c: number }).c;

    const todaySessions = resolveCoachSessionsForDate(db, today, null).filter((s) => !s.is_cancelled);
    const todayPresent = (db.prepare("SELECT COUNT(*) as c FROM coach_attendance WHERE attendance_date = ? AND status = 'present'").get(today) as { c: number }).c;
    const todayLate = (db.prepare("SELECT COUNT(*) as c FROM coach_attendance WHERE attendance_date = ? AND status = 'late'").get(today) as { c: number }).c;
    const todayAbsent = (db.prepare("SELECT COUNT(*) as c FROM coach_attendance WHERE attendance_date = ? AND status = 'absent'").get(today) as { c: number }).c;

    const attendanceByStatus = db.prepare(`
      SELECT status, COUNT(*) as count
      FROM coach_attendance
      GROUP BY status
    `).all();

    const attendanceByLocation = db.prepare(`
      SELECT tl.name, tl.name_ar, COUNT(ca.id) as total,
             SUM(CASE WHEN ca.status = 'present' THEN 1 ELSE 0 END) as present_count,
             SUM(CASE WHEN ca.status = 'late' THEN 1 ELSE 0 END) as late_count,
             SUM(CASE WHEN ca.status = 'absent' THEN 1 ELSE 0 END) as absent_count
      FROM training_locations tl
      LEFT JOIN coach_attendance ca ON ca.location_id = tl.id
      WHERE tl.deleted_at IS NULL
      GROUP BY tl.id
    `).all();

    const coachAttendanceSummary = db.prepare(`
      SELECT c.id, c.full_name, c.full_name_ar,
             COUNT(ca.id) as total_records,
             SUM(CASE WHEN ca.status = 'present' THEN 1 ELSE 0 END) as present_count,
             SUM(CASE WHEN ca.status = 'late' THEN 1 ELSE 0 END) as late_count,
             SUM(CASE WHEN ca.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
             COALESCE(SUM(ca.duration_minutes), 0) as total_minutes
      FROM coaches c
      LEFT JOIN coach_attendance ca ON ca.coach_id = c.id
      WHERE c.deleted_at IS NULL
      GROUP BY c.id
    `).all();

    const courseEnrollments = db.prepare(`
      SELECT c.title, c.title_ar, COUNT(e.id) as enrollments
      FROM courses c
      LEFT JOIN enrollments e ON e.course_id = c.id
      WHERE c.deleted_at IS NULL
      GROUP BY c.id
      ORDER BY enrollments DESC
    `).all();

    const traineeRegistrations = db.prepare(`
      SELECT strftime('%Y-%m', registration_date) as month, COUNT(*) as count
      FROM trainees
      WHERE deleted_at IS NULL
      GROUP BY month
      ORDER BY month ASC
      LIMIT 6
    `).all();

    const recentAttendance = db.prepare(`
      SELECT ca.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as location_name, tl.name_ar as location_name_ar
      FROM coach_attendance ca
      JOIN coaches c ON c.id = ca.coach_id
      JOIN training_locations tl ON tl.id = ca.location_id
      ORDER BY ca.attendance_date DESC, ca.id DESC
      LIMIT 8
    `).all();

    res.json({
      success: true,
      data: {
        widgets: {
          total_coaches: totalCoaches,
          active_coaches: activeCoaches,
          total_trainees: totalTrainees,
          total_courses: totalCourses,
          published_videos: publishedVideos,
          upcoming_events: upcomingEvents,
          today_sessions: todaySessions.length,
          today_present_coaches: todayPresent,
          today_late_coaches: todayLate,
          today_absent_coaches: todayAbsent,
        },
        charts: {
          attendance_by_status: attendanceByStatus,
          attendance_by_location: attendanceByLocation,
          coach_attendance: coachAttendanceSummary,
          course_enrollments: courseEnrollments,
          trainee_registrations: traineeRegistrations,
        },
        recent_attendance: recentAttendance,
        today_schedule_preview: todaySessions,
      },
    });
  });

  router.get('/dashboard/coach', auth, requireRoles('coach', 'head_coach', 'super_admin'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const coachId = user.coach_id;
    if (!coachId) {
      res.status(404).json({ success: false, message: 'No coach profile linked to account', message_ar: 'لا يوجد ملف مدرب مرتبط بالحساب' });
      return;
    }

    const today = formatLocalDate();
    const todaySessions = resolveCoachSessionsForDate(db, today, coachId);
    const assignedLocations = db.prepare(`
      SELECT tl.*, cla.start_date, cla.end_date, cla.is_active
      FROM coach_location_assignments cla
      JOIN training_locations tl ON tl.id = cla.location_id
      WHERE cla.coach_id = ? AND cla.is_active = 1 AND tl.deleted_at IS NULL
    `).all(coachId);

    const weeklySchedules = db.prepare(`
      SELECT cs.*, tl.name as location_name, tl.name_ar as location_name_ar, tl.code as location_code
      FROM coach_schedules cs
      JOIN training_locations tl ON tl.id = cs.location_id
      WHERE cs.coach_id = ? AND cs.deleted_at IS NULL
      ORDER BY cs.day_of_week ASC, cs.start_time ASC
    `).all(coachId);

    const attendanceHistory = db.prepare(`
      SELECT ca.*, tl.name as location_name, tl.name_ar as location_name_ar
      FROM coach_attendance ca
      JOIN training_locations tl ON tl.id = ca.location_id
      WHERE ca.coach_id = ?
      ORDER BY ca.attendance_date DESC, ca.id DESC
      LIMIT 20
    `).all(coachId);

    const announcements = db.prepare(`
      SELECT * FROM announcements
      WHERE status = 'published' AND audience IN ('all', 'coaches')
      ORDER BY publish_date DESC, id DESC
      LIMIT 10
    `).all();

    const assignedTrainees = db.prepare(`
      SELECT DISTINCT t.id, t.full_name, t.full_name_ar, t.category, t.phone, t.status, c.title as course_title, c.title_ar as course_title_ar
      FROM enrollments e
      JOIN courses c ON c.id = e.course_id
      JOIN trainees t ON t.id = e.trainee_id
      WHERE c.coach_id = ? AND t.deleted_at IS NULL
    `).all(coachId);

    const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
    const nextSession = todaySessions.find((s) => !s.is_cancelled && timeToMinutes(s.end_time) >= nowMins) || null;

    res.json({
      success: true,
      data: {
        today_date: today,
        today_sessions: todaySessions,
        next_session: nextSession,
        assigned_locations: assignedLocations,
        weekly_schedules: weeklySchedules,
        attendance_history: attendanceHistory,
        announcements,
        assigned_trainees: assignedTrainees,
      },
    });
  });

  router.get('/dashboard/trainee', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    const traineeId = user.trainee_id;

    const announcements = db.prepare(`
      SELECT * FROM announcements
      WHERE status = 'published' AND audience IN ('all', 'trainees')
      ORDER BY publish_date DESC, id DESC
      LIMIT 10
    `).all();

    const upcomingEvents = db.prepare(`
      SELECT e.*, tl.name as location_name, tl.name_ar as location_name_ar,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.status IN ('pending', 'approved')) as registered_count
      FROM events e
      LEFT JOIN training_locations tl ON tl.id = e.location_id
      WHERE e.is_published = 1 AND e.status IN ('upcoming', 'ongoing')
      ORDER BY e.start_date ASC
    `).all();

    if (!traineeId) {
      res.json({
        success: true,
        data: { enrollments: [], videos: [], event_registrations: [], upcoming_events: upcomingEvents, announcements, certificates: [] },
      });
      return;
    }

    const enrollments = db.prepare(`
      SELECT e.*, c.title, c.title_ar, c.slug, c.thumbnail, c.level, c.category, c.lessons_count, c.duration_hours,
             co.full_name as coach_name, co.full_name_ar as coach_name_ar,
             (SELECT COUNT(*) FROM course_lessons cl WHERE cl.course_id = c.id) as total_lessons,
             (SELECT COUNT(*) FROM course_progress cp WHERE cp.enrollment_id = e.id) as completed_lessons
      FROM enrollments e
      JOIN courses c ON c.id = e.course_id
      JOIN coaches co ON co.id = c.coach_id
      WHERE e.trainee_id = ? AND c.deleted_at IS NULL
      ORDER BY e.enrolled_at DESC
    `).all(traineeId);

    const enrolledCourseIds = (enrollments as Array<{ course_id: number }>).map((e) => e.course_id);
    const allVideos = db.prepare(`
      SELECT cv.*, c.title as course_title, c.title_ar as course_title_ar
      FROM course_videos cv
      LEFT JOIN courses c ON c.id = cv.course_id
      WHERE cv.status = 'published'
      ORDER BY cv.id DESC
    `).all() as Array<Record<string, unknown>>;

    const authorizedVideos = allVideos.filter((v) => {
      if (v.visibility === 'public') return true;
      if (v.visibility === 'course_only' && v.course_id && enrolledCourseIds.includes(Number(v.course_id))) return true;
      return false;
    });

    const eventRegistrations = db.prepare(`
      SELECT er.*, e.title as event_title, e.title_ar as event_title_ar, e.start_date, e.event_type, e.location_text
      FROM event_registrations er
      JOIN events e ON e.id = er.event_id
      WHERE er.trainee_id = ?
      ORDER BY er.registered_at DESC
    `).all(traineeId);

    const certificates = (enrollments as Array<Record<string, unknown>>).filter((e) => e.certificate_code);

    res.json({
      success: true,
      data: {
        enrollments,
        videos: authorizedVideos,
        event_registrations: eventRegistrations,
        upcoming_events: upcomingEvents,
        announcements,
        certificates,
      },
    });
  });

  // ==================== COACHES ====================
  router.get('/coaches', auth, adminOnly, (req, res) => {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    let sql = `
      SELECT c.*,
             (SELECT COUNT(*) FROM coach_location_assignments cla WHERE cla.coach_id = c.id AND cla.is_active = 1) as assigned_locations_count,
             (SELECT COUNT(*) FROM coach_schedules cs WHERE cs.coach_id = c.id AND cs.deleted_at IS NULL AND cs.status = 'active') as schedules_count
      FROM coaches c
      WHERE c.deleted_at IS NULL
    `;
    const params: Array<string | number> = [];
    if (search) {
      sql += ' AND (c.full_name LIKE ? OR c.full_name_ar LIKE ? OR c.email LIKE ? OR c.specialization LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (status) {
      sql += ' AND c.account_status = ?';
      params.push(status);
    }
    sql += ' ORDER BY c.id ASC';
    const rows = db.prepare(sql).all(...params);
    res.json({ success: true, data: rows });
  });

  router.get('/coaches/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const coach = db.prepare('SELECT * FROM coaches WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!coach) {
      res.status(404).json({ success: false, message: 'Coach not found', message_ar: 'المدرب غير موجود' });
      return;
    }
    const locations = db.prepare(`
      SELECT cla.*, tl.name, tl.name_ar, tl.code, tl.city
      FROM coach_location_assignments cla
      JOIN training_locations tl ON tl.id = cla.location_id
      WHERE cla.coach_id = ?
      ORDER BY cla.is_active DESC, cla.start_date DESC
    `).all(id);
    const schedules = db.prepare(`
      SELECT cs.*, tl.name as location_name, tl.name_ar as location_name_ar
      FROM coach_schedules cs
      JOIN training_locations tl ON tl.id = cs.location_id
      WHERE cs.coach_id = ? AND cs.deleted_at IS NULL
      ORDER BY cs.day_of_week ASC, cs.start_time ASC
    `).all(id);
    const attendance = db.prepare(`
      SELECT ca.*, tl.name as location_name, tl.name_ar as location_name_ar
      FROM coach_attendance ca
      JOIN training_locations tl ON tl.id = ca.location_id
      WHERE ca.coach_id = ?
      ORDER BY ca.attendance_date DESC LIMIT 20
    `).all(id);
    res.json({ success: true, data: { coach, locations, schedules, attendance } });
  });

  router.post('/coaches', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.full_name || !b.email || !b.phone) {
      res.status(422).json({ success: false, message: 'Full name, email, and phone are required', message_ar: 'الاسم الكامل والبريد والهاتف مطلوبون' });
      return;
    }
    const cleanEmail = String(b.email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ success: false, message: 'Email already in use', message_ar: 'البريد الإلكتروني مستخدم بالفعل' });
      return;
    }
    const roleSlug = b.is_head_coach ? 'head_coach' : 'coach';
    const roleRow = db.prepare('SELECT id FROM roles WHERE slug = ?').get(roleSlug) as { id: number };
    const hash = bcrypt.hashSync(String(b.password || 'Coach@123'), 10);

    const createdId = withTransaction(db, () => {
      const uRes = db.prepare(`
        INSERT INTO users (role_id, full_name, full_name_ar, email, password_hash, phone, avatar_url, status, preferred_lang)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 'ar')
      `).run(roleRow.id, b.full_name, b.full_name_ar || b.full_name, cleanEmail, hash, b.phone, b.profile_picture || null);

      const cRes = db.prepare(`
        INSERT INTO coaches (
          user_id, full_name, full_name_ar, profile_picture, email, phone, address,
          date_of_birth, gender, qualification, qualification_ar, experience_years,
          specialization, specialization_ar, employment_start_date, employment_status,
          account_status, emergency_contact, notes, grace_period_minutes, early_checkin_minutes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
      `).run(
        Number(uRes.lastInsertRowid),
        b.full_name,
        b.full_name_ar || b.full_name,
        b.profile_picture || null,
        cleanEmail,
        b.phone,
        b.address || '',
        b.date_of_birth || null,
        b.gender || 'male',
        b.qualification || 'Certified Swimming Coach',
        b.qualification_ar || b.qualification || 'مدرب سباحة معتمد',
        Number(b.experience_years || 1),
        b.specialization || 'General Swimming',
        b.specialization_ar || b.specialization || 'تدريب سباحة عام',
        b.employment_start_date || formatLocalDate(),
        b.employment_status || 'full_time',
        b.emergency_contact || '',
        b.notes || '',
        b.grace_period_minutes !== undefined && b.grace_period_minutes !== '' ? Number(b.grace_period_minutes) : null,
        b.early_checkin_minutes !== undefined && b.early_checkin_minutes !== '' ? Number(b.early_checkin_minutes) : null
      );
      return Number(cRes.lastInsertRowid);
    });

    const coach = db.prepare('SELECT * FROM coaches WHERE id = ?').get(createdId);
    res.status(201).json({ success: true, data: coach });
  });

  router.put('/coaches/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const existing = db.prepare('SELECT * FROM coaches WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Coach not found', message_ar: 'المدرب غير موجود' });
      return;
    }

    withTransaction(db, () => {
      db.prepare(`
        UPDATE coaches SET
          full_name = ?, full_name_ar = ?, phone = ?, address = ?, date_of_birth = ?, gender = ?,
          qualification = ?, qualification_ar = ?, experience_years = ?, specialization = ?, specialization_ar = ?,
          employment_status = ?, account_status = ?, emergency_contact = ?, notes = ?,
          grace_period_minutes = ?, early_checkin_minutes = ?, profile_picture = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        b.full_name ?? existing.full_name,
        b.full_name_ar ?? existing.full_name_ar,
        b.phone ?? existing.phone,
        b.address ?? existing.address,
        b.date_of_birth ?? existing.date_of_birth,
        b.gender ?? existing.gender,
        b.qualification ?? existing.qualification,
        b.qualification_ar ?? existing.qualification_ar,
        b.experience_years !== undefined ? Number(b.experience_years) : existing.experience_years,
        b.specialization ?? existing.specialization,
        b.specialization_ar ?? existing.specialization_ar,
        b.employment_status ?? existing.employment_status,
        b.account_status ?? existing.account_status,
        b.emergency_contact ?? existing.emergency_contact,
        b.notes ?? existing.notes,
        b.grace_period_minutes !== undefined && b.grace_period_minutes !== '' && b.grace_period_minutes !== null ? Number(b.grace_period_minutes) : null,
        b.early_checkin_minutes !== undefined && b.early_checkin_minutes !== '' && b.early_checkin_minutes !== null ? Number(b.early_checkin_minutes) : null,
        b.profile_picture ?? existing.profile_picture,
        id
      );

      db.prepare('UPDATE users SET full_name = ?, full_name_ar = ?, phone = ?, status = ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(b.full_name ?? existing.full_name, b.full_name_ar ?? existing.full_name_ar, b.phone ?? existing.phone, (b.account_status ?? existing.account_status) === 'active' ? 'active' : 'inactive', existing.user_id);
    });

    res.json({ success: true, data: db.prepare('SELECT * FROM coaches WHERE id = ?').get(id) });
  });

  router.post('/coaches/:id/toggle-status', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const coach = db.prepare('SELECT * FROM coaches WHERE id = ? AND deleted_at IS NULL').get(id) as { user_id: number; account_status: string } | undefined;
    if (!coach) {
      res.status(404).json({ success: false, message: 'Coach not found', message_ar: 'المدرب غير موجود' });
      return;
    }
    const next = coach.account_status === 'active' ? 'inactive' : 'active';
    withTransaction(db, () => {
      db.prepare("UPDATE coaches SET account_status = ?, updated_at = datetime('now') WHERE id = ?").run(next, id);
      db.prepare("UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?").run(next, coach.user_id);
    });
    res.json({ success: true, data: { id, account_status: next } });
  });

  router.post('/coaches/:id/reset-password', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const newPassword = String(req.body?.password || '');
    if (newPassword.length < 6) {
      res.status(422).json({ success: false, message: 'Password must be at least 6 characters', message_ar: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
      return;
    }
    const coach = db.prepare('SELECT user_id FROM coaches WHERE id = ? AND deleted_at IS NULL').get(id) as { user_id: number } | undefined;
    if (!coach) {
      res.status(404).json({ success: false, message: 'Coach not found', message_ar: 'المدرب غير موجود' });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(bcrypt.hashSync(newPassword, 10), coach.user_id);
    res.json({ success: true, message: 'Password reset successfully', message_ar: 'تم إعادة تعيين كلمة المرور بنجاح' });
  });

  router.delete('/coaches/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const coach = db.prepare('SELECT user_id FROM coaches WHERE id = ? AND deleted_at IS NULL').get(id) as { user_id: number } | undefined;
    if (!coach) {
      res.status(404).json({ success: false, message: 'Coach not found', message_ar: 'المدرب غير موجود' });
      return;
    }
    withTransaction(db, () => {
      db.prepare("UPDATE coaches SET deleted_at = datetime('now'), account_status = 'inactive' WHERE id = ?").run(id);
      db.prepare("UPDATE users SET deleted_at = datetime('now'), status = 'inactive' WHERE id = ?").run(coach.user_id);
    });
    res.json({ success: true, message: 'Coach deleted', message_ar: 'تم حذف المدرب' });
  });

  // ==================== TRAINING LOCATIONS ====================
  router.get('/locations', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'coach' && user.coach_id) {
      const rows = db.prepare(`
        SELECT tl.*, cla.start_date, cla.end_date
        FROM coach_location_assignments cla
        JOIN training_locations tl ON tl.id = cla.location_id
        WHERE cla.coach_id = ? AND cla.is_active = 1 AND tl.deleted_at IS NULL
        ORDER BY tl.name ASC
      `).all(user.coach_id);
      res.json({ success: true, data: rows });
      return;
    }
    const rows = db.prepare('SELECT * FROM training_locations WHERE deleted_at IS NULL ORDER BY id ASC').all();
    res.json({ success: true, data: rows });
  });

  router.post('/locations', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.name || !b.code || b.latitude === undefined || b.longitude === undefined) {
      res.status(422).json({ success: false, message: 'Name, code, latitude, and longitude are required', message_ar: 'الاسم والكود وخطوط الطول والعرض مطلوبة' });
      return;
    }
    const exists = db.prepare('SELECT id FROM training_locations WHERE code = ?').get(String(b.code).trim());
    if (exists) {
      res.status(409).json({ success: false, message: 'Location code already exists', message_ar: 'كود الموقع مستخدم بالفعل' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO training_locations (name, name_ar, code, description, description_ar, address, city, latitude, longitude, gps_radius_meters, contact_info, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.name, b.name_ar || b.name, String(b.code).trim(), b.description || '', b.description_ar || b.description || '',
      b.address || '', b.city || 'Cairo', Number(b.latitude), Number(b.longitude),
      Math.max(20, Number(b.gps_radius_meters || 150)), b.contact_info || '', b.status || 'active'
    );
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM training_locations WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.put('/locations/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const existing = db.prepare('SELECT * FROM training_locations WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Location not found', message_ar: 'الموقع غير موجود' });
      return;
    }
    db.prepare(`
      UPDATE training_locations SET
        name = ?, name_ar = ?, code = ?, description = ?, description_ar = ?, address = ?, city = ?,
        latitude = ?, longitude = ?, gps_radius_meters = ?, contact_info = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.name ?? existing.name,
      b.name_ar ?? existing.name_ar,
      b.code ?? existing.code,
      b.description ?? existing.description,
      b.description_ar ?? existing.description_ar,
      b.address ?? existing.address,
      b.city ?? existing.city,
      b.latitude !== undefined ? Number(b.latitude) : existing.latitude,
      b.longitude !== undefined ? Number(b.longitude) : existing.longitude,
      b.gps_radius_meters !== undefined ? Math.max(20, Number(b.gps_radius_meters)) : existing.gps_radius_meters,
      b.contact_info ?? existing.contact_info,
      b.status ?? existing.status,
      id
    );
    res.json({ success: true, data: db.prepare('SELECT * FROM training_locations WHERE id = ?').get(id) });
  });

  router.delete('/locations/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    db.prepare("UPDATE training_locations SET status = 'archived', deleted_at = datetime('now') WHERE id = ?").run(id);
    res.json({ success: true, message: 'Location archived', message_ar: 'تم أرشفة الموقع' });
  });

  // ==================== COACH LOCATION ASSIGNMENTS (Admin Only) ====================
  router.get('/assignments', auth, adminOnly, (_req, res) => {
    const rows = db.prepare(`
      SELECT cla.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as location_name, tl.name_ar as location_name_ar, tl.code as location_code
      FROM coach_location_assignments cla
      JOIN coaches c ON c.id = cla.coach_id AND c.deleted_at IS NULL
      JOIN training_locations tl ON tl.id = cla.location_id AND tl.deleted_at IS NULL
      ORDER BY cla.is_active DESC, cla.id DESC
    `).all();
    res.json({ success: true, data: rows });
  });

  router.post('/assignments', auth, adminOnly, (req: AuthRequest, res) => {
    const { coach_id, location_id, start_date, end_date, is_active } = req.body ?? {};
    if (!coach_id || !location_id) {
      res.status(422).json({ success: false, message: 'Coach and location are required', message_ar: 'المدرب والموقع مطلوبان' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO coach_location_assignments (coach_id, location_id, start_date, end_date, is_active, assigned_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(Number(coach_id), Number(location_id), start_date || formatLocalDate(), end_date || null, is_active === false ? 0 : 1, req.authUser!.id);

    const coachUser = db.prepare('SELECT user_id FROM coaches WHERE id = ?').get(Number(coach_id)) as { user_id: number } | undefined;
    const loc = db.prepare('SELECT name, name_ar FROM training_locations WHERE id = ?').get(Number(location_id)) as { name: string; name_ar: string } | undefined;
    if (coachUser && loc) {
      db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type) VALUES (?, ?, ?, ?, ?, ?)')
        .run(coachUser.user_id, 'New Pool Assignment', 'تعيين مسبح جديد', `You have been assigned to ${loc.name}.`, `تم تعيينك للتدريب في ${loc.name_ar}.`, 'location');
    }

    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM coach_location_assignments WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.put('/assignments/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const { is_active, end_date, start_date } = req.body ?? {};
    const existing = db.prepare('SELECT * FROM coach_location_assignments WHERE id = ?').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Assignment not found', message_ar: 'التعيين غير موجود' });
      return;
    }
    db.prepare(`
      UPDATE coach_location_assignments
      SET is_active = ?, start_date = ?, end_date = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      start_date ?? existing.start_date,
      end_date !== undefined ? end_date : existing.end_date,
      id
    );
    res.json({ success: true, data: db.prepare('SELECT * FROM coach_location_assignments WHERE id = ?').get(id) });
  });

  router.delete('/assignments/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM coach_location_assignments WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  // ==================== WEEKLY SCHEDULES & EXCEPTIONS ====================
  function hasScheduleOverlap(
    coachId: number,
    dayOfWeek: number,
    startTime: string,
    endTime: string,
    excludeId?: number
  ): boolean {
    const rows = db.prepare(`
      SELECT id, start_time, end_time FROM coach_schedules
      WHERE coach_id = ? AND day_of_week = ? AND status = 'active' AND deleted_at IS NULL
      ${excludeId ? 'AND id != ?' : ''}
    `).all(...(excludeId ? [coachId, dayOfWeek, excludeId] : [coachId, dayOfWeek])) as Array<{ id: number; start_time: string; end_time: string }>;

    const newS = timeToMinutes(startTime);
    const newE = timeToMinutes(endTime);
    return rows.some((r) => newS < timeToMinutes(r.end_time) && newE > timeToMinutes(r.start_time));
  }

  router.get('/schedules', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    const coachFilter = user.role === 'coach' ? user.coach_id : (req.query.coach_id ? Number(req.query.coach_id) : null);
    const locationFilter = req.query.location_id ? Number(req.query.location_id) : null;
    const dayFilter = req.query.day_of_week !== undefined && req.query.day_of_week !== '' ? Number(req.query.day_of_week) : null;

    let sql = `
      SELECT cs.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as location_name, tl.name_ar as location_name_ar, tl.code as location_code
      FROM coach_schedules cs
      JOIN coaches c ON c.id = cs.coach_id AND c.deleted_at IS NULL
      JOIN training_locations tl ON tl.id = cs.location_id AND tl.deleted_at IS NULL
      WHERE cs.deleted_at IS NULL
    `;
    const params: Array<string | number> = [];
    if (coachFilter) {
      sql += ' AND cs.coach_id = ?';
      params.push(coachFilter);
    }
    if (locationFilter) {
      sql += ' AND cs.location_id = ?';
      params.push(locationFilter);
    }
    if (dayFilter !== null) {
      sql += ' AND cs.day_of_week = ?';
      params.push(dayFilter);
    }
    sql += ' ORDER BY cs.day_of_week ASC, cs.start_time ASC';
    res.json({ success: true, data: db.prepare(sql).all(...params) });
  });

  router.get('/schedules/today', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    const dateStr = String(req.query.date || formatLocalDate());
    const coachId = user.role === 'coach' ? user.coach_id : (req.query.coach_id ? Number(req.query.coach_id) : null);
    const sessions = resolveCoachSessionsForDate(db, dateStr, coachId);
    res.json({ success: true, data: sessions });
  });

  router.post('/schedules', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    const coachId = Number(b.coach_id);
    const locationId = Number(b.location_id);
    const dayOfWeek = Number(b.day_of_week);
    const startTime = String(b.start_time || '');
    const endTime = String(b.end_time || '');

    if (!coachId || !locationId || isNaN(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || !startTime || !endTime) {
      res.status(422).json({ success: false, message: 'Coach, location, day of week, start and end times are required', message_ar: 'المدرب والموقع واليوم وأوقات البدء والانتهاء مطلوبة' });
      return;
    }
    if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
      res.status(422).json({ success: false, message: 'End time must be after start time', message_ar: 'وقت الانتهاء يجب أن يكون بعد وقت البدء' });
      return;
    }
    if (hasScheduleOverlap(coachId, dayOfWeek, startTime, endTime)) {
      res.status(409).json({ success: false, message: 'Schedule overlaps with an existing session for this coach', message_ar: 'يوجد تعارض في المواعيد مع حصة أخرى لنفس المدرب' });
      return;
    }

    const info = db.prepare(`
      INSERT INTO coach_schedules (coach_id, location_id, day_of_week, start_time, end_time, early_checkin_window, grace_period, status, effective_from, effective_until)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      coachId,
      locationId,
      dayOfWeek,
      startTime,
      endTime,
      b.early_checkin_window !== undefined && b.early_checkin_window !== '' && b.early_checkin_window !== null ? Number(b.early_checkin_window) : null,
      b.grace_period !== undefined && b.grace_period !== '' && b.grace_period !== null ? Number(b.grace_period) : null,
      b.status || 'active',
      b.effective_from || formatLocalDate(),
      b.effective_until || null
    );

    const coachUser = db.prepare('SELECT user_id FROM coaches WHERE id = ?').get(coachId) as { user_id: number } | undefined;
    if (coachUser) {
      db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type) VALUES (?, ?, ?, ?, ?, ?)')
        .run(coachUser.user_id, 'Weekly Schedule Updated', 'تحديث الجدول الأسبوعي', `New recurring session added (${startTime} - ${endTime}).`, `تمت إضافة حصة أسبوعية جديدة (${startTime} - ${endTime}).`, 'schedule');
    }

    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM coach_schedules WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.put('/schedules/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM coach_schedules WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Schedule not found', message_ar: 'الجدول غير موجود' });
      return;
    }
    const b = req.body ?? {};
    const coachId = Number(b.coach_id ?? existing.coach_id);
    const dayOfWeek = Number(b.day_of_week ?? existing.day_of_week);
    const startTime = String(b.start_time ?? existing.start_time);
    const endTime = String(b.end_time ?? existing.end_time);

    if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
      res.status(422).json({ success: false, message: 'End time must be after start time', message_ar: 'وقت الانتهاء يجب أن يكون بعد وقت البدء' });
      return;
    }
    if ((b.status ?? existing.status) === 'active' && hasScheduleOverlap(coachId, dayOfWeek, startTime, endTime, id)) {
      res.status(409).json({ success: false, message: 'Schedule overlaps with an existing session for this coach', message_ar: 'يوجد تعارض مع حصة أخرى لنفس المدرب' });
      return;
    }

    db.prepare(`
      UPDATE coach_schedules SET
        coach_id = ?, location_id = ?, day_of_week = ?, start_time = ?, end_time = ?,
        early_checkin_window = ?, grace_period = ?, status = ?, effective_from = ?, effective_until = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      coachId,
      Number(b.location_id ?? existing.location_id),
      dayOfWeek,
      startTime,
      endTime,
      b.early_checkin_window !== undefined ? (b.early_checkin_window === '' || b.early_checkin_window === null ? null : Number(b.early_checkin_window)) : existing.early_checkin_window,
      b.grace_period !== undefined ? (b.grace_period === '' || b.grace_period === null ? null : Number(b.grace_period)) : existing.grace_period,
      b.status ?? existing.status,
      b.effective_from ?? existing.effective_from,
      b.effective_until !== undefined ? (b.effective_until || null) : existing.effective_until,
      id
    );

    res.json({ success: true, data: db.prepare('SELECT * FROM coach_schedules WHERE id = ?').get(id) });
  });

  router.post('/schedules/copy-week', auth, adminOnly, (req, res) => {
    const { source_coach_id, target_coach_id, source_day, target_days } = req.body ?? {};
    const srcCoach = Number(source_coach_id);
    const dstCoach = Number(target_coach_id || source_coach_id);
    if (!srcCoach || !Array.isArray(target_days) || target_days.length === 0) {
      res.status(422).json({ success: false, message: 'Source coach and target days are required', message_ar: 'المدرب المصدر والأيام المستهدفة مطلوبة' });
      return;
    }

    const srcRows = db.prepare(`
      SELECT * FROM coach_schedules
      WHERE coach_id = ? AND deleted_at IS NULL AND status = 'active'
      ${source_day !== undefined && source_day !== '' ? 'AND day_of_week = ?' : ''}
    `).all(...(source_day !== undefined && source_day !== '' ? [srcCoach, Number(source_day)] : [srcCoach])) as Array<Record<string, SQLInputValue>>;

    let created = 0;
    let skipped = 0;
    const insert = db.prepare(`
      INSERT INTO coach_schedules (coach_id, location_id, day_of_week, start_time, end_time, early_checkin_window, grace_period, status, effective_from, effective_until)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `);

    withTransaction(db, () => {
      for (const s of srcRows) {
        for (const td of target_days) {
          const day = Number(td);
          if (hasScheduleOverlap(dstCoach, day, String(s.start_time), String(s.end_time))) {
            skipped++;
            continue;
          }
          insert.run(dstCoach, s.location_id, day, s.start_time, s.end_time, s.early_checkin_window, s.grace_period, formatLocalDate(), s.effective_until);
          created++;
        }
      }
    });

    res.json({ success: true, data: { created, skipped } });
  });

  router.delete('/schedules/:id', auth, adminOnly, (req, res) => {
    db.prepare("UPDATE coach_schedules SET deleted_at = datetime('now'), status = 'inactive' WHERE id = ?").run(Number(req.params.id));
    res.json({ success: true, message: 'Schedule deleted', message_ar: 'تم حذف الحصة' });
  });

  // ==================== SCHEDULE EXCEPTIONS ====================
  router.get('/schedule-exceptions', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    let sql = `
      SELECT se.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as override_location_name, tl.name_ar as override_location_name_ar
      FROM schedule_exceptions se
      JOIN coaches c ON c.id = se.coach_id
      LEFT JOIN training_locations tl ON tl.id = se.override_location_id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];
    if (user.role === 'coach' && user.coach_id) {
      sql += ' AND se.coach_id = ?';
      params.push(user.coach_id);
    } else if (req.query.coach_id) {
      sql += ' AND se.coach_id = ?';
      params.push(Number(req.query.coach_id));
    }
    sql += ' ORDER BY se.exception_date DESC, se.id DESC';
    res.json({ success: true, data: db.prepare(sql).all(...params) });
  });

  router.post('/schedule-exceptions', auth, adminOnly, (req: AuthRequest, res) => {
    const b = req.body ?? {};
    if (!b.coach_id || !b.exception_date || !b.exception_type) {
      res.status(422).json({ success: false, message: 'Coach, date, and exception type are required', message_ar: 'المدرب والتاريخ ونوع الاستثناء مطلوبة' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO schedule_exceptions (schedule_id, coach_id, exception_date, exception_type, override_location_id, override_start_time, override_end_time, reason, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.schedule_id ? Number(b.schedule_id) : null,
      Number(b.coach_id),
      String(b.exception_date),
      String(b.exception_type),
      b.override_location_id ? Number(b.override_location_id) : null,
      b.override_start_time || null,
      b.override_end_time || null,
      b.reason || '',
      req.authUser!.id
    );

    const coachUser = db.prepare('SELECT user_id FROM coaches WHERE id = ?').get(Number(b.coach_id)) as { user_id: number } | undefined;
    if (coachUser) {
      db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          coachUser.user_id,
          'Schedule Exception Created',
          'تعديل استثنائي في الجدول',
          `Your session on ${b.exception_date} was updated (${b.exception_type}).`,
          `تم تعديل حصتك بتاريخ ${b.exception_date} (${b.exception_type}).`,
          'schedule'
        );
    }

    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM schedule_exceptions WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.delete('/schedule-exceptions/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM schedule_exceptions WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  // ==================== ATTENDANCE SETTINGS & GPS ATTENDANCE ====================
  router.get('/attendance/settings', auth, (_req, res) => {
    const row = db.prepare('SELECT * FROM attendance_settings WHERE id = 1').get();
    res.json({ success: true, data: row });
  });

  router.put('/attendance/settings', auth, adminOnly, (req: AuthRequest, res) => {
    const { grace_period_minutes, early_checkin_minutes, max_gps_accuracy_meters } = req.body ?? {};
    db.prepare(`
      UPDATE attendance_settings
      SET grace_period_minutes = ?, early_checkin_minutes = ?, max_gps_accuracy_meters = ?, updated_by = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(
      Math.max(0, Number(grace_period_minutes ?? 15)),
      Math.max(0, Number(early_checkin_minutes ?? 30)),
      Math.max(20, Number(max_gps_accuracy_meters ?? 150)),
      req.authUser!.id
    );
    res.json({ success: true, data: db.prepare('SELECT * FROM attendance_settings WHERE id = 1').get() });
  });

  router.get('/attendance/today', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    const dateStr = String(req.query.date || formatLocalDate());
    const coachId = user.role === 'coach' ? user.coach_id : (req.query.coach_id ? Number(req.query.coach_id) : null);
    const sessions = resolveCoachSessionsForDate(db, dateStr, coachId);
    res.json({ success: true, data: sessions });
  });

  router.post('/attendance/check-in', auth, requireRoles('coach', 'head_coach', 'super_admin'), (req: AuthRequest, res) => {
    const user = req.authUser!;
    const coachId = user.coach_id;
    if (!coachId) {
      res.status(403).json({ success: false, message: 'Only coaches can check in with GPS', message_ar: 'تسجيل الحضور متاح للمدربين فقط' });
      return;
    }

    const b = req.body ?? {};
    const lat = Number(b.latitude);
    const lng = Number(b.longitude);
    const accuracy = Number(b.accuracy);
    const scheduleId = b.schedule_id ? Number(b.schedule_id) : null;
    const exceptionId = b.exception_id ? Number(b.exception_id) : null;

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(422).json({ success: false, message: 'Valid GPS latitude and longitude are required', message_ar: 'إحداثيات الـ GPS غير صالحة' });
      return;
    }
    if (!Number.isFinite(accuracy) || accuracy <= 0) {
      res.status(422).json({ success: false, message: 'Valid GPS accuracy in meters is required', message_ar: 'دقة إشارة الـ GPS مطلوبة' });
      return;
    }

    const now = (process.env.NODE_ENV === 'test' && b.test_now) ? new Date(String(b.test_now)) : new Date();
    const dateStr = formatLocalDate(now);
    const sessions = resolveCoachSessionsForDate(db, dateStr, coachId);

    const session = sessions.find((s) => {
      if (scheduleId && s.schedule_id === scheduleId) return true;
      if (exceptionId && s.exception_id === exceptionId) return true;
      return false;
    });

    if (!session || session.is_cancelled) {
      res.status(404).json({ success: false, message: 'No active scheduled session found for today', message_ar: 'لا توجد حصة تدريبية نشطة مطابقة اليوم' });
      return;
    }

    if (!session.is_assigned_location) {
      res.status(403).json({
        success: false,
        message: 'You are not assigned to this training location',
        message_ar: 'غير مصرح لك بالحضور في هذا المسبح (غير معين لك)',
      });
      return;
    }

    const rules = getEffectiveAttendanceRules(db, coachId, session.schedule_id);
    if (accuracy > rules.maxGpsAccuracyMeters) {
      res.status(422).json({
        success: false,
        message: `GPS accuracy (${Math.round(accuracy)}m) is insufficient (max ${rules.maxGpsAccuracyMeters}m allowed)`,
        message_ar: `دقة الـ GPS (${Math.round(accuracy)}م) غير كافية (الحد الأقصى ${rules.maxGpsAccuracyMeters}م)`,
      });
      return;
    }

    if (session.attendance) {
      res.status(409).json({
        success: false,
        message: 'Already checked in for this session',
        message_ar: 'تم تسجيل الحضور لهذه الحصة مسبقاً',
      });
      return;
    }

    const distance = haversineMeters(lat, lng, session.latitude, session.longitude);
    if (distance > session.gps_radius_meters) {
      res.status(422).json({
        success: false,
        message: `Outside allowed pool radius: ${Math.round(distance)}m away (limit ${session.gps_radius_meters}m)`,
        message_ar: `أنت خارج النطاق المسموح للمسبح: المسافة ${Math.round(distance)} متر (المسموح ${session.gps_radius_meters} متر)`,
        data: { distance_meters: distance, allowed_radius_meters: session.gps_radius_meters },
      });
      return;
    }

    const nowMins = now.getHours() * 60 + now.getMinutes();
    const startMins = timeToMinutes(session.start_time);
    const endMins = timeToMinutes(session.end_time);
    const earliestMins = startMins - rules.earlyCheckinMinutes;
    const graceEndMins = startMins + rules.gracePeriodMinutes;

    if (nowMins < earliestMins) {
      res.status(422).json({
        success: false,
        message: `Too early to check in. Opens ${rules.earlyCheckinMinutes} minutes before ${session.start_time}.`,
        message_ar: `مبكر جداً لتسجيل الحضور. يفتح قبل الحصة بـ ${rules.earlyCheckinMinutes} دقيقة.`,
      });
      return;
    }
    if (nowMins > endMins) {
      res.status(422).json({
        success: false,
        message: 'Session time window has expired',
        message_ar: 'انتهى وقت الحصة التدريبية المحدد',
      });
      return;
    }

    const status = nowMins <= graceEndMins ? 'present' : 'late';
    const checkinIso = now.toISOString();

    const info = db.prepare(`
      INSERT INTO coach_attendance (
        coach_id, schedule_id, exception_id, location_id, attendance_date,
        scheduled_start, scheduled_end, checkin_lat, checkin_lng, checkin_accuracy,
        checkin_distance_meters, checkin_at, ip_address, user_agent, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      coachId,
      session.schedule_id,
      session.exception_id,
      session.location_id,
      dateStr,
      session.start_time,
      session.end_time,
      lat,
      lng,
      accuracy,
      distance,
      checkinIso,
      req.ip || 'unknown',
      String(req.headers['user-agent'] || 'unknown').slice(0, 200),
      status
    );

    const record = db.prepare('SELECT * FROM coach_attendance WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ success: true, data: record });
  });

  router.post('/attendance/check-out', auth, requireRoles('coach', 'head_coach', 'super_admin'), (req: AuthRequest, res) => {
    const coachId = req.authUser!.coach_id;
    if (!coachId) {
      res.status(403).json({ success: false, message: 'Only coaches can check out', message_ar: 'تسجيل الانصراف للمدربين فقط' });
      return;
    }

    const b = req.body ?? {};
    const attendanceId = Number(b.attendance_id);
    const lat = Number(b.latitude);
    const lng = Number(b.longitude);
    const accuracy = Number(b.accuracy);

    if (!attendanceId || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) || accuracy <= 0) {
      res.status(422).json({ success: false, message: 'Attendance ID and valid GPS coordinates are required', message_ar: 'معرف الحضور وإحداثيات GPS صالحة مطلوبة' });
      return;
    }

    const att = db.prepare(`
      SELECT ca.*, tl.latitude as loc_lat, tl.longitude as loc_lng, tl.gps_radius_meters
      FROM coach_attendance ca
      JOIN training_locations tl ON tl.id = ca.location_id
      WHERE ca.id = ? AND ca.coach_id = ?
    `).get(attendanceId, coachId) as (Record<string, unknown> & {
      loc_lat: number;
      loc_lng: number;
      gps_radius_meters: number;
      checkin_at: string;
      checkout_at: string | null;
      scheduled_end: string;
      status: string;
    }) | undefined;

    if (!att) {
      res.status(404).json({ success: false, message: 'Attendance record not found', message_ar: 'سجل الحضور غير موجود' });
      return;
    }
    if (att.checkout_at) {
      res.status(409).json({ success: false, message: 'Already checked out for this session', message_ar: 'تم تسجيل الانصراف لهذه الحصة مسبقاً' });
      return;
    }

    const rules = getEffectiveAttendanceRules(db, coachId, att.schedule_id ? Number(att.schedule_id) : null);
    if (accuracy > rules.maxGpsAccuracyMeters) {
      res.status(422).json({ success: false, message: 'GPS accuracy is insufficient for check-out', message_ar: 'دقة الـ GPS غير كافية لتسجيل الانصراف' });
      return;
    }

    const distance = haversineMeters(lat, lng, att.loc_lat, att.loc_lng);
    if (distance > att.gps_radius_meters) {
      res.status(422).json({
        success: false,
        message: `Outside allowed pool radius for check-out (${Math.round(distance)}m vs ${att.gps_radius_meters}m)`,
        message_ar: `أنت خارج نطاق المسبح المسموح للانصراف (${Math.round(distance)}م من أصل ${att.gps_radius_meters}م)`,
      });
      return;
    }

    const now = (process.env.NODE_ENV === 'test' && b.test_now) ? new Date(String(b.test_now)) : new Date();
    const checkinTime = new Date(att.checkin_at);
    const durationMinutes = Math.max(0, Math.round((now.getTime() - checkinTime.getTime()) / 60000));
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const endMins = timeToMinutes(att.scheduled_end);
    const nextStatus = nowMins < endMins - 5 ? 'early_leave' : att.status;

    db.prepare(`
      UPDATE coach_attendance
      SET checkout_lat = ?, checkout_lng = ?, checkout_accuracy = ?, checkout_distance_meters = ?,
          checkout_at = ?, duration_minutes = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(lat, lng, accuracy, distance, now.toISOString(), durationMinutes, nextStatus, attendanceId);

    res.json({ success: true, data: db.prepare('SELECT * FROM coach_attendance WHERE id = ?').get(attendanceId) });
  });

  router.get('/attendance/history', auth, (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'trainee') {
      res.status(403).json({ success: false, message: 'Trainees do not use coach GPS attendance', message_ar: 'المتدربون لا يستخدمون نظام حضور المدربين' });
      return;
    }

    const coachFilter = user.role === 'coach' ? user.coach_id : (req.query.coach_id ? Number(req.query.coach_id) : null);
    const locationFilter = req.query.location_id ? Number(req.query.location_id) : null;
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const fromDate = req.query.from ? String(req.query.from) : null;
    const toDate = req.query.to ? String(req.query.to) : null;
    const search = req.query.search ? String(req.query.search).trim() : null;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const offset = (page - 1) * limit;

    let where = ' WHERE 1=1 ';
    const params: Array<string | number> = [];
    if (coachFilter) {
      where += ' AND ca.coach_id = ?';
      params.push(coachFilter);
    }
    if (locationFilter) {
      where += ' AND ca.location_id = ?';
      params.push(locationFilter);
    }
    if (statusFilter) {
      where += ' AND ca.status = ?';
      params.push(statusFilter);
    }
    if (fromDate) {
      where += ' AND ca.attendance_date >= ?';
      params.push(fromDate);
    }
    if (toDate) {
      where += ' AND ca.attendance_date <= ?';
      params.push(toDate);
    }
    if (search) {
      where += ' AND (c.full_name LIKE ? OR c.full_name_ar LIKE ? OR tl.name LIKE ? OR tl.name_ar LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const totalRow = db.prepare(`
      SELECT COUNT(*) as total
      FROM coach_attendance ca
      JOIN coaches c ON c.id = ca.coach_id
      JOIN training_locations tl ON tl.id = ca.location_id
      ${where}
    `).get(...params) as { total: number };

    const rows = db.prepare(`
      SELECT ca.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as location_name, tl.name_ar as location_name_ar, tl.code as location_code
      FROM coach_attendance ca
      JOIN coaches c ON c.id = ca.coach_id
      JOIN training_locations tl ON tl.id = ca.location_id
      ${where}
      ORDER BY ca.attendance_date DESC, ca.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    res.json({
      success: true,
      data: rows,
      meta: { page, limit, total: totalRow.total, total_pages: Math.ceil(totalRow.total / limit) },
    });
  });

  router.get('/attendance/reports', auth, adminOnly, (req, res) => {
    markExpiredSessionsAbsent(db);
    const fromDate = req.query.from ? String(req.query.from) : new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const toDate = req.query.to ? String(req.query.to) : formatLocalDate();
    const coachFilter = req.query.coach_id ? Number(req.query.coach_id) : null;
    const locationFilter = req.query.location_id ? Number(req.query.location_id) : null;

    let where = ' WHERE ca.attendance_date >= ? AND ca.attendance_date <= ? ';
    const params: Array<string | number> = [fromDate, toDate];
    if (coachFilter) {
      where += ' AND ca.coach_id = ?';
      params.push(coachFilter);
    }
    if (locationFilter) {
      where += ' AND ca.location_id = ?';
      params.push(locationFilter);
    }

    const summary = db.prepare(`
      SELECT
        COUNT(*) as total_records,
        SUM(CASE WHEN ca.status = 'present' THEN 1 ELSE 0 END) as present_count,
        SUM(CASE WHEN ca.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN ca.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        SUM(CASE WHEN ca.status = 'early_leave' THEN 1 ELSE 0 END) as early_leave_count,
        COALESCE(SUM(ca.duration_minutes), 0) as total_working_minutes
      FROM coach_attendance ca
      ${where}
    `).get(...params) as Record<string, number>;

    const byCoach = db.prepare(`
      SELECT c.id, c.full_name, c.full_name_ar,
             COUNT(ca.id) as total,
             SUM(CASE WHEN ca.status = 'present' THEN 1 ELSE 0 END) as present_count,
             SUM(CASE WHEN ca.status = 'late' THEN 1 ELSE 0 END) as late_count,
             SUM(CASE WHEN ca.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
             SUM(CASE WHEN ca.status = 'early_leave' THEN 1 ELSE 0 END) as early_leave_count,
             COALESCE(SUM(ca.duration_minutes), 0) as working_minutes
      FROM coaches c
      LEFT JOIN coach_attendance ca ON ca.coach_id = c.id AND ca.attendance_date >= ? AND ca.attendance_date <= ?
      WHERE c.deleted_at IS NULL
      GROUP BY c.id
    `).all(fromDate, toDate);

    const byLocation = db.prepare(`
      SELECT tl.id, tl.name, tl.name_ar, tl.code,
             COUNT(ca.id) as total,
             SUM(CASE WHEN ca.status = 'present' THEN 1 ELSE 0 END) as present_count,
             SUM(CASE WHEN ca.status = 'late' THEN 1 ELSE 0 END) as late_count,
             SUM(CASE WHEN ca.status = 'absent' THEN 1 ELSE 0 END) as absent_count
      FROM training_locations tl
      LEFT JOIN coach_attendance ca ON ca.location_id = tl.id AND ca.attendance_date >= ? AND ca.attendance_date <= ?
      WHERE tl.deleted_at IS NULL
      GROUP BY tl.id
    `).all(fromDate, toDate);

    const records = db.prepare(`
      SELECT ca.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             tl.name as location_name, tl.name_ar as location_name_ar
      FROM coach_attendance ca
      JOIN coaches c ON c.id = ca.coach_id
      JOIN training_locations tl ON tl.id = ca.location_id
      ${where}
      ORDER BY ca.attendance_date DESC, ca.id DESC
    `).all(...params);

    res.json({ success: true, data: { summary, by_coach: byCoach, by_location: byLocation, records } });
  });

  router.put('/attendance/:id/override', auth, adminOnly, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const { status, reason, checkin_at, checkout_at } = req.body ?? {};
    const validStatuses = ['present', 'late', 'absent', 'early_leave', 'pending_review', 'rejected'];
    if (!validStatuses.includes(status) || !reason || !String(reason).trim()) {
      res.status(422).json({ success: false, message: 'Valid status and audit reason are required', message_ar: 'الحالة وسبب التعديل مطلوبان' });
      return;
    }
    const existing = db.prepare('SELECT * FROM coach_attendance WHERE id = ?').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Attendance record not found', message_ar: 'سجل الحضور غير موجود' });
      return;
    }

    const nextCheckin = (checkin_at !== undefined ? checkin_at : existing.checkin_at) as SQLInputValue;
    const nextCheckout = (checkout_at !== undefined ? checkout_at : existing.checkout_at) as SQLInputValue;
    let duration = existing.duration_minutes as number | null;
    if (nextCheckin && nextCheckout) {
      duration = Math.max(0, Math.round((new Date(String(nextCheckout)).getTime() - new Date(String(nextCheckin)).getTime()) / 60000));
    }

    withTransaction(db, () => {
      db.prepare(`
        UPDATE coach_attendance
        SET status = ?, checkin_at = ?, checkout_at = ?, duration_minutes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(status, nextCheckin, nextCheckout, duration, id);

      db.prepare(`
        INSERT INTO attendance_audit_logs (
          attendance_id, old_status, new_status, old_checkin_at, new_checkin_at,
          old_checkout_at, new_checkout_at, modified_by, reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        existing.status,
        status,
        existing.checkin_at,
        nextCheckin,
        existing.checkout_at,
        nextCheckout,
        req.authUser!.id,
        String(reason).trim()
      );
    });

    res.json({ success: true, data: db.prepare('SELECT * FROM coach_attendance WHERE id = ?').get(id) });
  });

  router.get('/attendance/:id/audit-logs', auth, adminOnly, (req, res) => {
    const rows = db.prepare(`
      SELECT aal.*, u.full_name as modified_by_name, u.full_name_ar as modified_by_name_ar
      FROM attendance_audit_logs aal
      JOIN users u ON u.id = aal.modified_by
      WHERE aal.attendance_id = ?
      ORDER BY aal.created_at DESC
    `).all(Number(req.params.id));
    res.json({ success: true, data: rows });
  });

  return router;
}
