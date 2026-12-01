import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { withTransaction } from '../db.ts';
import {
  type AuthRequest,
  extractOptionalAuth,
  requireAuth,
  requireRoles,
  createRateLimiter,
} from '../middleware/auth.ts';
import { formatLocalDate } from '../services/gps.ts';

export function createLmsRouter(db: DatabaseSync): Router {
  const router = Router();
  const auth = requireAuth(db);
  const optionalAuth = extractOptionalAuth(db);
  const adminOnly = requireRoles('super_admin', 'head_coach');
  const publicLimiter = createRateLimiter(60, 15 * 60 * 1000);

  // Secure image upload via multer
  const uploadDir = path.resolve(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const extMap: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
      };
      const ext = extMap[file.mimetype] || '.jpg';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  });
  const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Only JPG, PNG, and WebP images are allowed'));
      }
    },
  });

  router.post('/upload', auth, adminOnly, (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ success: false, message: err.message || 'Upload failed', message_ar: 'فشل رفع الملف' });
        return;
      }
      if (!req.file) {
        res.status(422).json({ success: false, message: 'No image file provided', message_ar: 'لم يتم اختيار ملف صورة' });
        return;
      }
      res.status(201).json({ success: true, data: { url: `/uploads/${req.file.filename}` } });
    });
  });

  // ==================== PUBLIC WEBSITE DATA ====================
  router.get('/public/home', (_req, res) => {
    const headCoach = db.prepare(`
      SELECT c.id, c.full_name, c.full_name_ar, c.profile_picture, c.qualification, c.qualification_ar,
             c.experience_years, c.specialization, c.specialization_ar
      FROM coaches c
      JOIN users u ON u.id = c.user_id
      JOIN roles r ON r.id = u.role_id
      WHERE r.slug = 'head_coach' AND c.deleted_at IS NULL
      LIMIT 1
    `).get();

    const coaches = db.prepare(`
      SELECT id, full_name, full_name_ar, profile_picture, qualification, qualification_ar, experience_years, specialization, specialization_ar
      FROM coaches WHERE deleted_at IS NULL AND account_status = 'active'
      ORDER BY id ASC LIMIT 6
    `).all();

    const courses = db.prepare(`
      SELECT co.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = co.id) as enrolled_count
      FROM courses co
      JOIN coaches c ON c.id = co.coach_id
      WHERE co.deleted_at IS NULL AND co.status = 'published'
      ORDER BY co.id ASC LIMIT 6
    `).all();

    const videos = db.prepare(`
      SELECT id, title, title_ar, description, description_ar, thumbnail, video_url, provider, duration_seconds, category, visibility
      FROM course_videos
      WHERE status = 'published' AND visibility = 'public'
      ORDER BY id ASC LIMIT 6
    `).all();

    const events = db.prepare(`
      SELECT e.*, tl.name as location_name, tl.name_ar as location_name_ar,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.status IN ('pending', 'approved')) as registered_count
      FROM events e
      LEFT JOIN training_locations tl ON tl.id = e.location_id
      WHERE e.is_published = 1 AND e.status IN ('upcoming', 'ongoing')
      ORDER BY e.start_date ASC LIMIT 4
    `).all();

    const articles = db.prepare(`
      SELECT a.*, ac.name as category_name, ac.name_ar as category_name_ar, u.full_name as author_name, u.full_name_ar as author_name_ar
      FROM articles a
      JOIN article_categories ac ON ac.id = a.category_id
      JOIN users u ON u.id = a.author_id
      WHERE a.status = 'published'
      ORDER BY a.id DESC LIMIT 4
    `).all();

    const galleryItems = db.prepare(`
      SELECT gi.*, g.title as gallery_title, g.title_ar as gallery_title_ar, g.category
      FROM gallery_items gi
      JOIN galleries g ON g.id = gi.gallery_id
      WHERE gi.is_published = 1 AND g.is_published = 1
      ORDER BY gi.id ASC LIMIT 6
    `).all();

    const locations = db.prepare(`
      SELECT id, name, name_ar, code, address, city, latitude, longitude, gps_radius_meters, contact_info
      FROM training_locations WHERE deleted_at IS NULL AND status = 'active'
    `).all();

    const stats = {
      coaches: (db.prepare("SELECT COUNT(*) as c FROM coaches WHERE deleted_at IS NULL AND account_status = 'active'").get() as { c: number }).c,
      trainees: (db.prepare('SELECT COUNT(*) as c FROM trainees WHERE deleted_at IS NULL').get() as { c: number }).c,
      courses: (db.prepare("SELECT COUNT(*) as c FROM courses WHERE deleted_at IS NULL AND status = 'published'").get() as { c: number }).c,
      locations: (db.prepare("SELECT COUNT(*) as c FROM training_locations WHERE deleted_at IS NULL AND status = 'active'").get() as { c: number }).c,
    };

    res.json({
      success: true,
      data: { head_coach: headCoach, coaches, courses, videos, events, articles, gallery_items: galleryItems, locations, stats },
    });
  });

  router.post('/public/contact', publicLimiter, (req, res) => {
    const { name, email, phone, subject, message } = req.body ?? {};
    if (!name || !email || !message) {
      res.status(422).json({ success: false, message: 'Name, email, and message are required', message_ar: 'الاسم والبريد والرسالة مطلوبة' });
      return;
    }
    const info = db.prepare('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?)')
      .run(String(name).trim(), String(email).trim(), phone ? String(phone).trim() : null, String(subject || 'General Inquiry').trim(), String(message).trim());
    res.status(201).json({ success: true, data: { id: Number(info.lastInsertRowid) } });
  });

  // ==================== COURSES & LESSONS ====================
  router.get('/courses', optionalAuth, (req: AuthRequest, res) => {
    const user = req.authUser;
    const isAdminOrCoach = user && ['super_admin', 'head_coach', 'coach'].includes(user.role);
    const level = req.query.level ? String(req.query.level) : null;
    const search = req.query.search ? String(req.query.search).trim() : null;

    let sql = `
      SELECT co.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar,
             (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = co.id) as enrolled_count,
             (SELECT COUNT(*) FROM course_lessons cl WHERE cl.course_id = co.id) as actual_lessons_count
      FROM courses co
      JOIN coaches c ON c.id = co.coach_id
      WHERE co.deleted_at IS NULL
    `;
    const params: Array<string | number> = [];
    if (!isAdminOrCoach) {
      sql += " AND co.status = 'published'";
    }
    if (level) {
      sql += ' AND co.level = ?';
      params.push(level);
    }
    if (search) {
      sql += ' AND (co.title LIKE ? OR co.title_ar LIKE ? OR co.category LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    sql += ' ORDER BY co.id DESC';
    res.json({ success: true, data: db.prepare(sql).all(...params) });
  });

  router.get('/courses/:idOrSlug', optionalAuth, (req: AuthRequest, res) => {
    const param = String(req.params.idOrSlug);
    const isNumeric = /^\d+$/.test(param);
    const course = db.prepare(`
      SELECT co.*, c.full_name as coach_name, c.full_name_ar as coach_name_ar, c.profile_picture as coach_avatar,
             c.qualification as coach_qualification, c.qualification_ar as coach_qualification_ar
      FROM courses co
      JOIN coaches c ON c.id = co.coach_id
      WHERE co.deleted_at IS NULL AND ${isNumeric ? 'co.id = ?' : 'co.slug = ?'}
    `).get(isNumeric ? Number(param) : param) as Record<string, unknown> | undefined;

    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found', message_ar: 'الدورة غير موجودة' });
      return;
    }

    const user = req.authUser;
    const isPrivileged = user && ['super_admin', 'head_coach', 'coach'].includes(user.role);
    if (course.status !== 'published' && !isPrivileged) {
      res.status(404).json({ success: false, message: 'Course not found', message_ar: 'الدورة غير موجودة' });
      return;
    }

    let enrollment: Record<string, unknown> | null = null;
    let completedLessonIds: number[] = [];
    if (user?.trainee_id) {
      enrollment = (db.prepare('SELECT * FROM enrollments WHERE trainee_id = ? AND course_id = ?').get(user.trainee_id, Number(course.id)) as Record<string, unknown> | undefined) ?? null;
      if (enrollment) {
        completedLessonIds = (db.prepare('SELECT lesson_id FROM course_progress WHERE enrollment_id = ?').all(Number(enrollment.id)) as Array<{ lesson_id: number }>).map((r) => r.lesson_id);
      }
    }

    const lessons = db.prepare('SELECT * FROM course_lessons WHERE course_id = ? ORDER BY lesson_order ASC').all(Number(course.id));
    const videosRaw = db.prepare("SELECT * FROM course_videos WHERE course_id = ? AND status = 'published' ORDER BY id ASC").all(Number(course.id)) as Array<Record<string, unknown>>;

    const hasAccess = Boolean(isPrivileged || enrollment);
    const videos = videosRaw.map((v) => {
      const unlocked = v.visibility === 'public' || hasAccess;
      return unlocked ? v : { ...v, video_url: null, is_locked: true };
    });

    res.json({
      success: true,
      data: { course, lessons, videos, enrollment, completed_lesson_ids: completedLessonIds },
    });
  });

  router.post('/courses', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.coach_id) {
      res.status(422).json({ success: false, message: 'Course title and coach are required', message_ar: 'عنوان الدورة والمدرب مطلوبان' });
      return;
    }
    const baseSlug = String(b.slug || b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `course-${Date.now()}`;
    const slug = db.prepare('SELECT id FROM courses WHERE slug = ?').get(baseSlug) ? `${baseSlug}-${Date.now()}` : baseSlug;

    const info = db.prepare(`
      INSERT INTO courses (title, title_ar, slug, description, description_ar, thumbnail, level, category, coach_id, duration_hours, lessons_count, price, is_free, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.title, b.title_ar || b.title, slug, b.description || '', b.description_ar || b.description || '',
      b.thumbnail || '/src/assets/images/course_competitive_freestyle_1796154220506.jpg',
      b.level || 'beginner', b.category || 'Freestyle', Number(b.coach_id),
      Number(b.duration_hours || 12), Number(b.lessons_count || 6), Number(b.price || 0),
      b.is_free ? 1 : (Number(b.price || 0) === 0 ? 1 : 0),
      b.status || 'published',
      (b.status || 'published') === 'published' ? new Date().toISOString() : null
    );
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM courses WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.put('/courses/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Course not found', message_ar: 'الدورة غير موجودة' });
      return;
    }
    const b = req.body ?? {};
    const status = b.status ?? existing.status;
    db.prepare(`
      UPDATE courses SET
        title = ?, title_ar = ?, description = ?, description_ar = ?, thumbnail = ?, level = ?, category = ?,
        coach_id = ?, duration_hours = ?, lessons_count = ?, price = ?, is_free = ?, status = ?,
        published_at = COALESCE(published_at, ?), updated_at = datetime('now')
      WHERE id = ?
    `).run(
      b.title ?? existing.title, b.title_ar ?? existing.title_ar,
      b.description ?? existing.description, b.description_ar ?? existing.description_ar,
      b.thumbnail ?? existing.thumbnail, b.level ?? existing.level, b.category ?? existing.category,
      Number(b.coach_id ?? existing.coach_id), Number(b.duration_hours ?? existing.duration_hours),
      Number(b.lessons_count ?? existing.lessons_count), Number(b.price ?? existing.price),
      b.is_free !== undefined ? (b.is_free ? 1 : 0) : existing.is_free,
      status, status === 'published' ? new Date().toISOString() : null, id
    );
    res.json({ success: true, data: db.prepare('SELECT * FROM courses WHERE id = ?').get(id) });
  });

  router.delete('/courses/:id', auth, adminOnly, (req, res) => {
    db.prepare("UPDATE courses SET deleted_at = datetime('now') WHERE id = ?").run(Number(req.params.id));
    res.json({ success: true });
  });

  router.post('/courses/:id/lessons', auth, adminOnly, (req, res) => {
    const courseId = Number(req.params.id);
    const b = req.body ?? {};
    if (!b.title) {
      res.status(422).json({ success: false, message: 'Lesson title is required', message_ar: 'عنوان الدرس مطلوب' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO course_lessons (course_id, title, title_ar, description, description_ar, lesson_order, duration_minutes, pdf_url, is_free_preview)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(courseId, b.title, b.title_ar || b.title, b.description || '', b.description_ar || '', Number(b.lesson_order || 1), Number(b.duration_minutes || 45), b.pdf_url || null, b.is_free_preview ? 1 : 0);
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM course_lessons WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.post('/courses/:id/enroll', auth, (req: AuthRequest, res) => {
    const courseId = Number(req.params.id);
    const user = req.authUser!;
    const traineeId = user.role === 'trainee' ? user.trainee_id : Number(req.body?.trainee_id || user.trainee_id);
    if (!traineeId) {
      res.status(422).json({ success: false, message: 'Trainee profile required to enroll', message_ar: 'يتطلب ملف متدرب للاشتراك في الدورة' });
      return;
    }
    const course = db.prepare("SELECT * FROM courses WHERE id = ? AND deleted_at IS NULL AND status = 'published'").get(courseId);
    if (!course) {
      res.status(404).json({ success: false, message: 'Published course not found', message_ar: 'الدورة غير متاحة' });
      return;
    }
    const existing = db.prepare('SELECT * FROM enrollments WHERE trainee_id = ? AND course_id = ?').get(traineeId, courseId);
    if (existing) {
      res.status(409).json({ success: false, message: 'Already enrolled in this course', message_ar: 'مسجل بالفعل في هذه الدورة' });
      return;
    }
    const info = db.prepare("INSERT INTO enrollments (trainee_id, course_id, status) VALUES (?, ?, 'active')").run(traineeId, courseId);
    db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type) VALUES (?, ?, ?, ?, ?, ?)')
      .run(user.id, 'Course Enrollment Confirmed', 'تم تأكيد الاشتراك في الدورة', 'You are now enrolled and can access all course lessons and videos.', 'تم اشتراكك بنجاح ويمكنك الآن الوصول لجميع الدروس والفيديوهات.', 'course');
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM enrollments WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.post('/courses/:id/lessons/:lessonId/complete', auth, (req: AuthRequest, res) => {
    const courseId = Number(req.params.id);
    const lessonId = Number(req.params.lessonId);
    const traineeId = req.authUser!.trainee_id;
    if (!traineeId) {
      res.status(403).json({ success: false, message: 'Trainee account required', message_ar: 'متاح لحساب المتدرب فقط' });
      return;
    }
    const enrollment = db.prepare('SELECT * FROM enrollments WHERE trainee_id = ? AND course_id = ?').get(traineeId, courseId) as { id: number } | undefined;
    if (!enrollment) {
      res.status(403).json({ success: false, message: 'Not enrolled in this course', message_ar: 'غير مشترك في هذه الدورة' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO course_progress (enrollment_id, lesson_id) VALUES (?, ?)').run(enrollment.id, lessonId);
    const totalLessons = (db.prepare('SELECT COUNT(*) as c FROM course_lessons WHERE course_id = ?').get(courseId) as { c: number }).c;
    const completedLessons = (db.prepare('SELECT COUNT(*) as c FROM course_progress WHERE enrollment_id = ?').get(enrollment.id) as { c: number }).c;

    let certificateCode: string | null = null;
    if (totalLessons > 0 && completedLessons >= totalLessons) {
      certificateCode = `CM-${new Date().getFullYear()}-${String(enrollment.id).padStart(4, '0')}`;
      db.prepare("UPDATE enrollments SET status = 'completed', certificate_code = COALESCE(certificate_code, ?) WHERE id = ?").run(certificateCode, enrollment.id);
    }

    res.json({ success: true, data: { completed_lessons: completedLessons, total_lessons: totalLessons, certificate_code: certificateCode } });
  });

  // ==================== VIDEO LIBRARY ====================
  router.get('/videos', optionalAuth, (req: AuthRequest, res) => {
    const user = req.authUser;
    const category = req.query.category ? String(req.query.category) : null;
    const isPrivileged = Boolean(user && ['super_admin', 'head_coach', 'coach'].includes(user.role));

    let enrolledIds: number[] = [];
    if (user?.trainee_id) {
      enrolledIds = (db.prepare('SELECT course_id FROM enrollments WHERE trainee_id = ?').all(user.trainee_id) as Array<{ course_id: number }>).map((e) => e.course_id);
    }

    let sql = `
      SELECT cv.*, c.title as course_title, c.title_ar as course_title_ar
      FROM course_videos cv
      LEFT JOIN courses c ON c.id = cv.course_id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];
    if (!isPrivileged) {
      sql += " AND cv.status = 'published' AND cv.visibility != 'private'";
    }
    if (category) {
      sql += ' AND cv.category = ?';
      params.push(category);
    }
    sql += ' ORDER BY cv.id DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    const result = rows.map((v) => {
      const unlocked =
        isPrivileged ||
        v.visibility === 'public' ||
        (v.visibility === 'course_only' && v.course_id && enrolledIds.includes(Number(v.course_id)));
      return unlocked ? { ...v, is_locked: false } : { ...v, video_url: null, is_locked: true };
    });

    res.json({ success: true, data: result });
  });

  router.get('/videos/:id', optionalAuth, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const video = db.prepare(`
      SELECT cv.*, c.title as course_title, c.title_ar as course_title_ar
      FROM course_videos cv
      LEFT JOIN courses c ON c.id = cv.course_id
      WHERE cv.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!video) {
      res.status(404).json({ success: false, message: 'Video not found', message_ar: 'الفيديو غير موجود' });
      return;
    }

    const user = req.authUser;
    const isPrivileged = Boolean(user && ['super_admin', 'head_coach', 'coach'].includes(user.role));

    if (video.visibility === 'private' && !isPrivileged) {
      res.status(403).json({ success: false, message: 'Access denied to private video', message_ar: 'هذا الفيديو خاص ومقيد الصلاحية' });
      return;
    }
    if (video.visibility === 'course_only' && !isPrivileged) {
      const enrolled = user?.trainee_id && video.course_id
        ? db.prepare('SELECT id FROM enrollments WHERE trainee_id = ? AND course_id = ?').get(user.trainee_id, Number(video.course_id))
        : null;
      if (!enrolled) {
        res.status(403).json({ success: false, message: 'Enroll in the course to watch this restricted video', message_ar: 'اشترك في الدورة لمشاهدة هذا الفيديو الحصري' });
        return;
      }
    }

    res.json({ success: true, data: video });
  });

  router.post('/videos', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.video_url) {
      res.status(422).json({ success: false, message: 'Title and video URL are required', message_ar: 'العنوان ورابط الفيديو مطلوبان' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO course_videos (title, title_ar, description, description_ar, thumbnail, video_url, provider, duration_seconds, category, course_id, lesson_id, visibility, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.title, b.title_ar || b.title, b.description || '', b.description_ar || '',
      b.thumbnail || '/src/assets/images/course_competitive_freestyle_1796154220506.jpg',
      String(b.video_url).trim(), b.provider === 'vimeo' ? 'vimeo' : 'youtube',
      Number(b.duration_seconds || 300), b.category || 'Swimming Techniques',
      b.course_id ? Number(b.course_id) : null, b.lesson_id ? Number(b.lesson_id) : null,
      b.visibility || 'public', b.status || 'published'
    );
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM course_videos WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.delete('/videos/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM course_videos WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  // ==================== TRAINEES ====================
  router.get('/trainees', auth, adminOnly, (req, res) => {
    const search = req.query.search ? String(req.query.search).trim() : '';
    const category = req.query.category ? String(req.query.category) : '';
    let sql = `
      SELECT t.*, tg.guardian_name, tg.guardian_phone,
             (SELECT COUNT(*) FROM enrollments e WHERE e.trainee_id = t.id) as courses_count
      FROM trainees t
      LEFT JOIN trainee_guardians tg ON tg.trainee_id = t.id
      WHERE t.deleted_at IS NULL
    `;
    const params: Array<string | number> = [];
    if (search) {
      sql += ' AND (t.full_name LIKE ? OR t.full_name_ar LIKE ? OR t.email LIKE ? OR t.phone LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (category) {
      sql += ' AND t.category = ?';
      params.push(category);
    }
    sql += ' ORDER BY t.id DESC';
    res.json({ success: true, data: db.prepare(sql).all(...params) });
  });

  router.post('/trainees', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.full_name || !b.email || !b.phone) {
      res.status(422).json({ success: false, message: 'Name, email, and phone are required', message_ar: 'الاسم والبريد والهاتف مطلوبة' });
      return;
    }
    const cleanEmail = String(b.email).trim().toLowerCase();
    const exists = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (exists) {
      res.status(409).json({ success: false, message: 'Email already exists', message_ar: 'البريد الإلكتروني مستخدم بالفعل' });
      return;
    }
    const traineeRole = db.prepare("SELECT id FROM roles WHERE slug = 'trainee'").get() as { id: number };
    const hash = bcrypt.hashSync(String(b.password || 'Trainee@123'), 10);

    const traineeId = withTransaction(db, () => {
      const uRes = db.prepare(`
        INSERT INTO users (role_id, full_name, full_name_ar, email, password_hash, phone, status, preferred_lang)
        VALUES (?, ?, ?, ?, ?, ?, 'active', 'ar')
      `).run(traineeRole.id, b.full_name, b.full_name_ar || b.full_name, cleanEmail, hash, b.phone);

      const tRes = db.prepare(`
        INSERT INTO trainees (user_id, full_name, full_name_ar, date_of_birth, gender, phone, email, address, category, emergency_contact, registration_date, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(uRes.lastInsertRowid), b.full_name, b.full_name_ar || b.full_name, b.date_of_birth || null,
        b.gender || 'male', b.phone, cleanEmail, b.address || '', b.category === 'child' ? 'child' : 'adult',
        b.emergency_contact || '', b.registration_date || formatLocalDate(), b.status || 'active'
      );
      const tid = Number(tRes.lastInsertRowid);
      if (b.guardian_name && b.guardian_phone) {
        db.prepare('INSERT INTO trainee_guardians (trainee_id, guardian_name, guardian_phone, relationship) VALUES (?, ?, ?, ?)')
          .run(tid, b.guardian_name, b.guardian_phone, 'parent');
      }
      return tid;
    });

    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM trainees WHERE id = ?').get(traineeId) });
  });

  router.put('/trainees/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM trainees WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Trainee not found', message_ar: 'المتدرب غير موجود' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE trainees SET full_name = ?, full_name_ar = ?, phone = ?, address = ?, category = ?, emergency_contact = ?, status = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(b.full_name ?? existing.full_name, b.full_name_ar ?? existing.full_name_ar, b.phone ?? existing.phone, b.address ?? existing.address, b.category ?? existing.category, b.emergency_contact ?? existing.emergency_contact, b.status ?? existing.status, id);
    res.json({ success: true, data: db.prepare('SELECT * FROM trainees WHERE id = ?').get(id) });
  });

  router.delete('/trainees/:id', auth, adminOnly, (req, res) => {
    db.prepare("UPDATE trainees SET deleted_at = datetime('now'), status = 'inactive' WHERE id = ?").run(Number(req.params.id));
    res.json({ success: true });
  });

  // ==================== EVENTS ====================
  router.get('/events', optionalAuth, (req: AuthRequest, res) => {
    const isAdmin = req.authUser && ['super_admin', 'head_coach'].includes(req.authUser.role);
    let sql = `
      SELECT e.*, tl.name as location_name, tl.name_ar as location_name_ar,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.status IN ('pending', 'approved')) as registered_count
      FROM events e
      LEFT JOIN training_locations tl ON tl.id = e.location_id
      WHERE 1=1
    `;
    if (!isAdmin) {
      sql += ' AND e.is_published = 1';
    }
    sql += ' ORDER BY e.start_date ASC';
    res.json({ success: true, data: db.prepare(sql).all() });
  });

  router.get('/events/:id', optionalAuth, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const event = db.prepare(`
      SELECT e.*, tl.name as location_name, tl.name_ar as location_name_ar,
             (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.status IN ('pending', 'approved')) as registered_count
      FROM events e
      LEFT JOIN training_locations tl ON tl.id = e.location_id
      WHERE e.id = ?
    `).get(id);
    if (!event) {
      res.status(404).json({ success: false, message: 'Event not found', message_ar: 'الفعالية غير موجودة' });
      return;
    }
    let myRegistration = null;
    if (req.authUser?.trainee_id) {
      myRegistration = db.prepare('SELECT * FROM event_registrations WHERE event_id = ? AND trainee_id = ?').get(id, req.authUser.trainee_id) ?? null;
    }
    res.json({ success: true, data: { event, my_registration: myRegistration } });
  });

  router.post('/events', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.start_date || !b.end_date) {
      res.status(422).json({ success: false, message: 'Title, start date, and end date are required', message_ar: 'العنوان وتاريخ البدء والانتهاء مطلوبة' });
      return;
    }
    const info = db.prepare(`
      INSERT INTO events (title, title_ar, description, description_ar, image, event_type, location_id, location_text, start_date, end_date, registration_deadline, capacity, fee, status, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      b.title, b.title_ar || b.title, b.description || '', b.description_ar || '',
      b.image || '/src/assets/images/event_championship_1796154221859.jpg',
      b.event_type || 'championship', b.location_id ? Number(b.location_id) : null,
      b.location_text || 'Cairo Olympic Aquatic Complex',
      b.start_date, b.end_date, b.registration_deadline || b.start_date,
      Math.max(1, Number(b.capacity || 50)), Number(b.fee || 0), b.status || 'upcoming',
      b.is_published === false ? 0 : 1
    );
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM events WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.put('/events/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, SQLInputValue> | undefined;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Event not found', message_ar: 'الفعالية غير موجودة' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE events SET title = ?, title_ar = ?, description = ?, description_ar = ?, event_type = ?,
        start_date = ?, end_date = ?, registration_deadline = ?, capacity = ?, fee = ?, status = ?, is_published = ?
      WHERE id = ?
    `).run(
      b.title ?? existing.title, b.title_ar ?? existing.title_ar,
      b.description ?? existing.description, b.description_ar ?? existing.description_ar,
      b.event_type ?? existing.event_type, b.start_date ?? existing.start_date, b.end_date ?? existing.end_date,
      b.registration_deadline ?? existing.registration_deadline, Number(b.capacity ?? existing.capacity),
      Number(b.fee ?? existing.fee), b.status ?? existing.status,
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : existing.is_published, id
    );
    res.json({ success: true, data: db.prepare('SELECT * FROM events WHERE id = ?').get(id) });
  });

  router.post('/events/:id/register', auth, (req: AuthRequest, res) => {
    const eventId = Number(req.params.id);
    const user = req.authUser!;
    const traineeId = user.role === 'trainee' ? user.trainee_id : Number(req.body?.trainee_id || user.trainee_id);
    if (!traineeId) {
      res.status(422).json({ success: false, message: 'Trainee profile required', message_ar: 'يتطلب ملف متدرب للتسجيل' });
      return;
    }

    try {
      const reg = withTransaction(db, () => {
        const ev = db.prepare('SELECT * FROM events WHERE id = ? AND is_published = 1').get(eventId) as { id: number; capacity: number; registration_deadline: string; status: string } | undefined;
        if (!ev || ev.status === 'cancelled' || ev.status === 'completed') {
          throw { status: 404, message: 'Event is not open for registration', message_ar: 'الفعالية غير متاحة للتسجيل' };
        }
        if (formatLocalDate() > ev.registration_deadline) {
          throw { status: 422, message: 'Registration deadline has passed', message_ar: 'انتهى موعد التسجيل في الفعالية' };
        }
        const dup = db.prepare('SELECT id FROM event_registrations WHERE event_id = ? AND trainee_id = ?').get(eventId, traineeId);
        if (dup) {
          throw { status: 409, message: 'Already registered for this event', message_ar: 'مسجل بالفعل في هذه الفعالية' };
        }
        const currentCount = (db.prepare("SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ? AND status IN ('pending', 'approved')").get(eventId) as { c: number }).c;
        if (currentCount >= ev.capacity) {
          throw { status: 422, message: 'Event capacity is full', message_ar: 'اكتمل العدد الأقصى للفعالية' };
        }
        const info = db.prepare("INSERT INTO event_registrations (event_id, trainee_id, status, notes) VALUES (?, ?, 'pending', ?)")
          .run(eventId, traineeId, req.body?.notes || '');
        return db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(Number(info.lastInsertRowid));
      });
      res.status(201).json({ success: true, data: reg });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string; message_ar?: string };
      res.status(e.status || 500).json({ success: false, message: e.message || 'Registration failed', message_ar: e.message_ar || 'فشل التسجيل' });
    }
  });

  router.get('/events/:id/registrations', auth, adminOnly, (req, res) => {
    const rows = db.prepare(`
      SELECT er.*, t.full_name as trainee_name, t.full_name_ar as trainee_name_ar, t.phone, t.email, t.category
      FROM event_registrations er
      JOIN trainees t ON t.id = er.trainee_id
      WHERE er.event_id = ?
      ORDER BY er.registered_at DESC
    `).all(Number(req.params.id));
    res.json({ success: true, data: rows });
  });

  router.put('/event-registrations/:id/review', auth, adminOnly, (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status === 'approved' ? 'approved' : 'rejected';
    const reg = db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(id) as { trainee_id: number; event_id: number } | undefined;
    if (!reg) {
      res.status(404).json({ success: false, message: 'Registration not found', message_ar: 'طلب التسجيل غير موجود' });
      return;
    }
    db.prepare('UPDATE event_registrations SET status = ?, reviewed_by = ? WHERE id = ?').run(status, req.authUser!.id, id);

    const traineeUser = db.prepare('SELECT user_id FROM trainees WHERE id = ?').get(reg.trainee_id) as { user_id: number | null } | undefined;
    if (traineeUser?.user_id) {
      db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type) VALUES (?, ?, ?, ?, ?, ?)')
        .run(
          traineeUser.user_id,
          `Event Registration ${status}`,
          status === 'approved' ? 'تم قبول تسجيل الفعالية' : 'تم رفض تسجيل الفعالية',
          `Your event registration has been ${status}.`,
          status === 'approved' ? 'تمت الموافقة على تسجيلك في الفعالية.' : 'نعتذر، تم رفض طلب تسجيلك في الفعالية.',
          'event'
        );
    }

    res.json({ success: true, data: db.prepare('SELECT * FROM event_registrations WHERE id = ?').get(id) });
  });

  // ==================== ARTICLES, ANNOUNCEMENTS, GALLERY ====================
  router.get('/articles', optionalAuth, (req: AuthRequest, res) => {
    const isAdmin = req.authUser && ['super_admin', 'head_coach'].includes(req.authUser.role);
    const isTip = req.query.tip;
    let sql = `
      SELECT a.*, ac.name as category_name, ac.name_ar as category_name_ar, u.full_name as author_name, u.full_name_ar as author_name_ar
      FROM articles a
      JOIN article_categories ac ON ac.id = a.category_id
      JOIN users u ON u.id = a.author_id
      WHERE 1=1
    `;
    const params: Array<string | number> = [];
    if (!isAdmin) {
      sql += " AND a.status = 'published'";
    }
    if (isTip === '1' || isTip === '0') {
      sql += ' AND a.is_tip = ?';
      params.push(Number(isTip));
    }
    sql += ' ORDER BY a.id DESC';
    res.json({ success: true, data: db.prepare(sql).all(...params) });
  });

  router.get('/article-categories', (_req, res) => {
    res.json({ success: true, data: db.prepare('SELECT * FROM article_categories ORDER BY id ASC').all() });
  });

  router.post('/articles', auth, adminOnly, (req: AuthRequest, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.content) {
      res.status(422).json({ success: false, message: 'Title and content are required', message_ar: 'العنوان والمحتوى مطلوبان' });
      return;
    }
    const baseSlug = String(b.slug || b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `article-${Date.now()}`;
    const slug = db.prepare('SELECT id FROM articles WHERE slug = ?').get(baseSlug) ? `${baseSlug}-${Date.now()}` : baseSlug;
    const info = db.prepare(`
      INSERT INTO articles (title, title_ar, slug, content, content_ar, excerpt, excerpt_ar, featured_image, category_id, author_id, is_tip, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      b.title, b.title_ar || b.title, slug, b.content, b.content_ar || b.content,
      b.excerpt || String(b.content).slice(0, 120), b.excerpt_ar || String(b.content_ar || b.content).slice(0, 120),
      b.featured_image || '/src/assets/images/hero_swimming_pool_1796154219514.jpg',
      Number(b.category_id || 1), req.authUser!.id, b.is_tip ? 1 : 0, b.status || 'published'
    );
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM articles WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.delete('/articles/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM articles WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  router.get('/announcements', auth, (req: AuthRequest, res) => {
    const role = req.authUser!.role;
    let sql = 'SELECT * FROM announcements WHERE 1=1';
    if (role === 'coach') sql += " AND status = 'published' AND audience IN ('all', 'coaches')";
    if (role === 'trainee') sql += " AND status = 'published' AND audience IN ('all', 'trainees')";
    sql += ' ORDER BY publish_date DESC, id DESC';
    res.json({ success: true, data: db.prepare(sql).all() });
  });

  router.post('/announcements', auth, adminOnly, (req: AuthRequest, res) => {
    const b = req.body ?? {};
    if (!b.title || !b.content) {
      res.status(422).json({ success: false, message: 'Title and content are required', message_ar: 'العنوان والمحتوى مطلوبان' });
      return;
    }
    const audience = ['all', 'coaches', 'trainees'].includes(b.audience) ? b.audience : 'all';
    const info = db.prepare(`
      INSERT INTO announcements (title, title_ar, content, content_ar, audience, status, publish_date, created_by)
      VALUES (?, ?, ?, ?, ?, 'published', ?, ?)
    `).run(b.title, b.title_ar || b.title, b.content, b.content_ar || b.content, audience, b.publish_date || formatLocalDate(), req.authUser!.id);
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.delete('/announcements/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  router.get('/galleries', optionalAuth, (req: AuthRequest, res) => {
    const isAdmin = req.authUser && ['super_admin', 'head_coach'].includes(req.authUser.role);
    const albums = db.prepare(`SELECT * FROM galleries ${isAdmin ? '' : 'WHERE is_published = 1'} ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const items = db.prepare(`SELECT * FROM gallery_items ${isAdmin ? '' : 'WHERE is_published = 1'} ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const grouped = albums.map((a) => ({
      ...a,
      items: items.filter((i) => Number(i.gallery_id) === Number(a.id)),
    }));
    res.json({ success: true, data: grouped });
  });

  router.post('/galleries', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.title) {
      res.status(422).json({ success: false, message: 'Album title required', message_ar: 'عنوان الألبوم مطلوب' });
      return;
    }
    const info = db.prepare('INSERT INTO galleries (title, title_ar, category, description, description_ar, is_published) VALUES (?, ?, ?, ?, ?, 1)')
      .run(b.title, b.title_ar || b.title, b.category || 'Training', b.description || '', b.description_ar || '');
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM galleries WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.post('/galleries/:id/items', auth, adminOnly, (req, res) => {
    const b = req.body ?? {};
    if (!b.url) {
      res.status(422).json({ success: false, message: 'Media URL is required', message_ar: 'رابط الصورة أو الفيديو مطلوب' });
      return;
    }
    const info = db.prepare('INSERT INTO gallery_items (gallery_id, media_type, url, caption, caption_ar, is_published) VALUES (?, ?, ?, ?, ?, 1)')
      .run(Number(req.params.id), b.media_type === 'video' ? 'video' : 'image', b.url, b.caption || '', b.caption_ar || '');
    res.status(201).json({ success: true, data: db.prepare('SELECT * FROM gallery_items WHERE id = ?').get(Number(info.lastInsertRowid)) });
  });

  router.delete('/gallery-items/:id', auth, adminOnly, (req, res) => {
    db.prepare('DELETE FROM gallery_items WHERE id = ?').run(Number(req.params.id));
    res.json({ success: true });
  });

  // ==================== NOTIFICATIONS & CONTACT MESSAGES ====================
  router.get('/notifications', auth, (req: AuthRequest, res) => {
    const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.authUser!.id);
    res.json({ success: true, data: rows });
  });

  router.post('/notifications/:id/read', auth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.authUser!.id);
    res.json({ success: true });
  });

  router.post('/notifications/read-all', auth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
    res.json({ success: true });
  });

  router.get('/contact-messages', auth, adminOnly, (_req, res) => {
    res.json({ success: true, data: db.prepare('SELECT * FROM contact_messages ORDER BY id DESC LIMIT 50').all() });
  });

  return router;
}
