import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { withTransaction } from './db.ts';

export function seedDatabase(db: DatabaseSync): void {
  const existingUsers = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (existingUsers.count > 0) {
    return;
  }

  withTransaction(db, () => {
    // 1. Roles & Permissions
    const insertRole = db.prepare('INSERT INTO roles (slug, name, label_ar, label_en) VALUES (?, ?, ?, ?)');
    const rSuper = Number(insertRole.run('super_admin', 'Super Admin', 'مدير النظام العام', 'Super Admin').lastInsertRowid);
    const rHead = Number(insertRole.run('head_coach', 'Head Coach', 'المدرب العام (كابتن منصور)', 'Head Coach').lastInsertRowid);
    const rCoach = Number(insertRole.run('coach', 'Coach', 'مدرب سباحة', 'Coach').lastInsertRowid);
    const rTrainee = Number(insertRole.run('trainee', 'Trainee', 'متدرب', 'Trainee').lastInsertRowid);

    const perms = [
      ['manage_coaches', 'إدارة المدربين', 'Manage Coaches'],
      ['manage_locations', 'إدارة مواقع التدريب', 'Manage Locations'],
      ['manage_schedules', 'إدارة الجداول الأسبوعية', 'Manage Schedules'],
      ['manage_attendance', 'إدارة ومراجعة الحضور', 'Manage Attendance'],
      ['manage_courses', 'إدارة الدورات والفيديوهات', 'Manage Courses & Videos'],
      ['manage_trainees', 'إدارة المتدربين', 'Manage Trainees'],
      ['manage_events', 'إدارة البطولات والفعاليات', 'Manage Events'],
      ['manage_cms', 'إدارة المحتوى والمقالات', 'Manage CMS'],
      ['coach_checkin', 'تسجيل الحضور والانصراف بالـ GPS', 'Coach GPS Check-in/Out'],
      ['trainee_learning', 'متابعة الدورات والفعاليات', 'Trainee Courses & Events'],
    ];
    const insertPerm = db.prepare('INSERT INTO permissions (slug, label_ar, label_en) VALUES (?, ?, ?)');
    const permIds: Record<string, number> = {};
    for (const [slug, ar, en] of perms) {
      permIds[slug] = Number(insertPerm.run(slug, ar, en).lastInsertRowid);
    }

    const assignPerm = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    Object.values(permIds).forEach((pid) => assignPerm.run(rSuper, pid));
    ['manage_coaches', 'manage_locations', 'manage_schedules', 'manage_attendance', 'manage_courses', 'manage_trainees', 'manage_events', 'manage_cms', 'coach_checkin'].forEach((s) => assignPerm.run(rHead, permIds[s]));
    assignPerm.run(rCoach, permIds['coach_checkin']);
    assignPerm.run(rTrainee, permIds['trainee_learning']);

    // 2. Users (Dev passwords hashed with bcrypt)
    const adminHash = bcrypt.hashSync('ChangeMe@123', 10);
    const coachHash = bcrypt.hashSync('Coach@123', 10);
    const traineeHash = bcrypt.hashSync('Trainee@123', 10);

    const insertUser = db.prepare(`
      INSERT INTO users (role_id, full_name, full_name_ar, email, password_hash, phone, avatar_url, status, preferred_lang)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 'ar')
    `);

    const uAdmin = Number(insertUser.run(rSuper, 'System Administrator', 'مدير النظام العام', 'admin@cmansour.com', adminHash, '+201000000001', '/src/assets/images/head_coach_mansour_1796154220093.jpg').lastInsertRowid);
    const uHead = Number(insertUser.run(rHead, 'Capt. Mansour El-Sayed', 'كابتن منصور السيد', 'mansour@cmansour.com', coachHash, '+201001122334', '/src/assets/images/head_coach_mansour_1796154220093.jpg').lastInsertRowid);
    const uCoach1 = Number(insertUser.run(rCoach, 'Capt. Tarek Nabil', 'كابتن طارق نبيل', 'tarek@cmansour.com', coachHash, '+201002233445', '/src/assets/images/course_competitive_freestyle_1796154220506.jpg').lastInsertRowid);
    const uCoach2 = Number(insertUser.run(rCoach, 'Capt. Sara Hassan', 'كابتن سارة حسن', 'sara@cmansour.com', coachHash, '+201003344556', '/src/assets/images/course_kids_academy_1796154222084.jpg').lastInsertRowid);
    const uCoach3 = Number(insertUser.run(rCoach, 'Capt. Omar Farouk', 'كابتن عمر فاروق', 'omar@cmansour.com', coachHash, '+201004455667', '/src/assets/images/gallery_training_camp_1796154222152.jpg').lastInsertRowid);

    const uTrainee1 = Number(insertUser.run(rTrainee, 'Youssef Ahmed', 'يوسف أحمد', 'youssef@cmansour.com', traineeHash, '+201112233441', null).lastInsertRowid);
    const uTrainee2 = Number(insertUser.run(rTrainee, 'Layla Mahmoud', 'ليلى محمود', 'layla@cmansour.com', traineeHash, '+201112233442', null).lastInsertRowid);
    const uTrainee3 = Number(insertUser.run(rTrainee, 'Karim Mostafa', 'كريم مصطفى', 'karim@cmansour.com', traineeHash, '+201112233443', null).lastInsertRowid);
    const uTrainee4 = Number(insertUser.run(rTrainee, 'Nour Sherif', 'نور شريف', 'nour@cmansour.com', traineeHash, '+201112233444', null).lastInsertRowid);

    // 3. Coaches (Head Coach + 3 Coaches)
    const insertCoach = db.prepare(`
      INSERT INTO coaches (
        user_id, full_name, full_name_ar, profile_picture, email, phone, address,
        date_of_birth, gender, qualification, qualification_ar, experience_years,
        specialization, specialization_ar, employment_start_date, employment_status,
        account_status, emergency_contact, notes, grace_period_minutes, early_checkin_minutes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
    `);

    const cHead = Number(insertCoach.run(
      uHead, 'Capt. Mansour El-Sayed', 'كابتن منصور السيد', '/src/assets/images/head_coach_mansour_1796154220093.jpg',
      'mansour@cmansour.com', '+201001122334', 'Nasr City, Cairo', '1986-04-12', 'male',
      'ASCA Level 5 Olympic Coach', 'مدرب أولمبي معتمد ASCA المستوى الخامس', 15,
      'Competitive Freestyle & Butterfly', 'السباحة التنافسية والفراشة', '2016-01-01', 'full_time',
      '+201009988776', 'Founder and Head Coach of C.MANSOUR Academy', 15, 30
    ).lastInsertRowid);

    const c1 = Number(insertCoach.run(
      uCoach1, 'Capt. Tarek Nabil', 'كابتن طارق نبيل', '/src/assets/images/course_competitive_freestyle_1796154220506.jpg',
      'tarek@cmansour.com', '+201002233445', 'Heliopolis, Cairo', '1991-08-20', 'male',
      'FINA Certified Sprint Coach', 'مدرب سباقات السرعة معتمد FINA', 9,
      'Sprint Freestyle & Starts/Turns', 'سباقات السرعة والدوران', '2019-03-15', 'full_time',
      '+201007766554', 'Lead sprint team coach', 15, 30
    ).lastInsertRowid);

    const c2 = Number(insertCoach.run(
      uCoach2, 'Capt. Sara Hassan', 'كابتن سارة حسن', '/src/assets/images/course_kids_academy_1796154222084.jpg',
      'sara@cmansour.com', '+201003344556', 'Zamalek, Cairo', '1993-11-05', 'female',
      'Youth Aquatic Development Specialist', 'أخصائية تطوير السباحة للناشئين', 7,
      'Junior Foundations & Backstroke', 'تأسيس الناشئين وسباحة الظهر', '2020-09-01', 'full_time',
      '+201006655443', 'Specializes in children age 5-12', 10, 30
    ).lastInsertRowid);

    const c3 = Number(insertCoach.run(
      uCoach3, 'Capt. Omar Farouk', 'كابتن عمر فاروق', '/src/assets/images/gallery_training_camp_1796154222152.jpg',
      'omar@cmansour.com', '+201004455667', 'Maadi, Cairo', '1990-02-14', 'male',
      'National Endurance & IM Coach', 'مدرب التحمل والمتنوعة', 11,
      'Breaststroke & Individual Medley', 'سباحة الصدر والمتنوعة', '2021-02-01', 'part_time',
      '+201005544332', 'Evening conditioning groups', null, null
    ).lastInsertRowid);

    // 4. Trainees & Guardians
    const insertTrainee = db.prepare(`
      INSERT INTO trainees (user_id, full_name, full_name_ar, date_of_birth, gender, phone, email, address, category, emergency_contact, registration_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `);
    const t1 = Number(insertTrainee.run(uTrainee1, 'Youssef Ahmed', 'يوسف أحمد', '2014-05-10', 'male', '+201112233441', 'youssef@cmansour.com', 'Nasr City, Cairo', 'child', '+201223344551', '2025-09-15').lastInsertRowid);
    const t2 = Number(insertTrainee.run(uTrainee2, 'Layla Mahmoud', 'ليلى محمود', '2001-07-22', 'female', '+201112233442', 'layla@cmansour.com', 'Zamalek, Cairo', 'adult', '+201223344552', '2025-10-01').lastInsertRowid);
    const t3 = Number(insertTrainee.run(uTrainee3, 'Karim Mostafa', 'كريم مصطفى', '2012-12-03', 'male', '+201112233443', 'karim@cmansour.com', 'Maadi, Cairo', 'child', '+201223344553', '2026-01-12').lastInsertRowid);
    const t4 = Number(insertTrainee.run(uTrainee4, 'Nour Sherif', 'نور شريف', '1998-03-19', 'female', '+201112233444', 'nour@cmansour.com', 'Heliopolis, Cairo', 'adult', '+201223344554', '2026-02-20').lastInsertRowid);

    const insertGuardian = db.prepare('INSERT INTO trainee_guardians (trainee_id, guardian_name, guardian_phone, relationship) VALUES (?, ?, ?, ?)');
    insertGuardian.run(t1, 'Ahmed Kamal', '+201223344551', 'Father');
    insertGuardian.run(t3, 'Mostafa Ezzat', '+201223344553', 'Father');

    // 5. Training Locations (3 Pools)
    const insertLocation = db.prepare(`
      INSERT INTO training_locations (name, name_ar, code, description, description_ar, address, city, latitude, longitude, gps_radius_meters, contact_info, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `);
    const loc1 = Number(insertLocation.run(
      'Cairo Olympic Aquatic Complex', 'المجمع الأولمبي للسباحة - مدينة نصر', 'POOL-CAI-01',
      '50m 10-lane Olympic indoor heated pool with electronic timing.',
      'حمام سباحة أولمبي مغطى 50 متر بعشر حارات ومزود بتوقيت إلكتروني.',
      'Cairo International Stadium, Nasr City', 'Cairo', 30.0691, 31.3095, 200, '+201001122330'
    ).lastInsertRowid);
    const loc2 = Number(insertLocation.run(
      'Gezira Sporting Pool', 'حمام سباحة الجزيرة الرياضي', 'POOL-ZMK-02',
      '25m semi-Olympic training pool tailored for technique & junior squads.',
      'حمام سباحة نصف أولمبي 25 متر مخصص لتطوير المهارات وفرق الناشئين.',
      'Gezira Club St, Zamalek', 'Cairo', 30.0566, 31.2243, 180, '+201001122331'
    ).lastInsertRowid);
    const loc3 = Number(insertLocation.run(
      'Maadi Championship Pool', 'حمام سباحة المعادي للبطولات', 'POOL-MAD-03',
      'Outdoor 50m training facility for endurance and summer camps.',
      'حمام سباحة خارجي 50 متر لتدريبات التحمل ومعسكرات البطولة.',
      'Road 9, Maadi', 'Cairo', 29.9602, 31.2569, 200, '+201001122332'
    ).lastInsertRowid);

    // 6. Coach Location Assignments
    const insertAssign = db.prepare(`
      INSERT INTO coach_location_assignments (coach_id, location_id, start_date, end_date, is_active, assigned_by)
      VALUES (?, ?, '2026-01-01', NULL, 1, ?)
    `);
    insertAssign.run(cHead, loc1, uAdmin);
    insertAssign.run(cHead, loc2, uAdmin);
    insertAssign.run(c1, loc1, uAdmin);
    insertAssign.run(c1, loc3, uAdmin);
    insertAssign.run(c2, loc2, uAdmin);
    insertAssign.run(c2, loc1, uAdmin);
    insertAssign.run(c3, loc3, uAdmin);

    // 7. Attendance Settings (Global Default: 15 min grace, 30 min early check-in, 150m GPS accuracy)
    db.prepare(`
      INSERT INTO attendance_settings (id, grace_period_minutes, early_checkin_minutes, max_gps_accuracy_meters, updated_by)
      VALUES (1, 15, 30, 150, ?)
    `).run(uAdmin);

    // 8. Weekly Coach Schedules (Cover all days of week + ensure today always has sessions!)
    const insertSched = db.prepare(`
      INSERT INTO coach_schedules (coach_id, location_id, day_of_week, start_time, end_time, early_checkin_window, grace_period, status, effective_from, effective_until)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', '2026-01-01', NULL)
    `);
    const todayDow = new Date().getDay();
    const otherDays = [0, 1, 2, 3, 4, 5, 6];

    // Give every coach realistic recurring sessions including todayDow
    const scheduleRows: number[] = [];
    for (const dow of otherDays) {
      if (dow === 6 || dow === 1 || dow === 3 || dow === todayDow) {
        scheduleRows.push(Number(insertSched.run(cHead, loc1, dow, '09:00', '12:00', 30, 15).lastInsertRowid));
        scheduleRows.push(Number(insertSched.run(c1, loc1, dow, '16:00', '19:00', 30, 15).lastInsertRowid));
        scheduleRows.push(Number(insertSched.run(c2, loc2, dow, '15:00', '18:00', 30, 10).lastInsertRowid));
      }
      if (dow === 0 || dow === 2 || dow === 4 || dow === todayDow) {
        scheduleRows.push(Number(insertSched.run(c3, loc3, dow, '17:00', '20:00', 30, 15).lastInsertRowid));
      }
    }
    // Add an evening session for Head Coach on todayDow too so GPS check-in can be tested live anytime
    const nowHour = new Date().getHours();
    const liveStart = `${String(nowHour).padStart(2, '0')}:00`;
    const liveEnd = `${String((nowHour + 3) % 24).padStart(2, '0')}:00`;
    const liveSchedTarek = Number(insertSched.run(c1, loc1, todayDow, liveStart, liveEnd === '00:00' ? '23:59' : liveEnd, 30, 15).lastInsertRowid);

    // 9. Schedule Exception (Example preserving recurring schedule)
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO schedule_exceptions (schedule_id, coach_id, exception_date, exception_type, override_location_id, override_start_time, override_end_time, reason, created_by)
      VALUES (?, ?, ?, 'modify', ?, '10:00', '13:00', 'Pool maintenance at Nasr City, moved to Gezira Pool for one day', ?)
    `).run(scheduleRows[0], cHead, tomorrow, loc2, uAdmin);

    // 10. Historical Attendance & Audit Logs (Last 5 days)
    const insertAtt = db.prepare(`
      INSERT INTO coach_attendance (
        coach_id, schedule_id, location_id, attendance_date, scheduled_start, scheduled_end,
        checkin_lat, checkin_lng, checkin_accuracy, checkin_distance_meters, checkin_at,
        checkout_lat, checkout_lng, checkout_accuracy, checkout_distance_meters, checkout_at,
        duration_minutes, ip_address, user_agent, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '127.0.0.1', 'Mozilla/5.0', ?, ?)
    `);

    const dates = [1, 2, 3, 4, 5].map((d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10));
    const att1 = Number(insertAtt.run(cHead, scheduleRows[0], loc1, dates[0], '09:00', '12:00', 30.0691, 31.3095, 14, 12.4, `${dates[0]}T08:52:00Z`, 30.0692, 31.3094, 16, 15.1, `${dates[0]}T12:04:00Z`, 192, 'present', 'On-time morning squad').lastInsertRowid);
    insertAtt.run(c1, liveSchedTarek, loc1, dates[0], '16:00', '19:00', 30.0693, 31.3096, 18, 24.5, `${dates[0]}T16:19:00Z`, 30.0691, 31.3095, 12, 8.2, `${dates[0]}T19:02:00Z`, 163, 'late', 'Traffic delay 4 min past grace');
    insertAtt.run(c2, scheduleRows[2], loc2, dates[0], '15:00', '18:00', 30.0566, 31.2243, 11, 5.8, `${dates[0]}T14:55:00Z`, 30.0565, 31.2244, 13, 14.0, `${dates[0]}T18:01:00Z`, 186, 'present', null);
    insertAtt.run(c3, scheduleRows[3], loc3, dates[1], '17:00', '20:00', null, null, null, null, null, null, null, null, null, null, 0, 'absent', 'Unexcused absence');
    insertAtt.run(c1, liveSchedTarek, loc1, dates[2], '16:00', '19:00', 30.0691, 31.3095, 15, 10.2, `${dates[2]}T15:56:00Z`, 30.0691, 31.3095, 15, 11.0, `${dates[2]}T19:05:00Z`, 189, 'present', null);
    insertAtt.run(c2, scheduleRows[2], loc2, dates[3], '15:00', '18:00', 30.0567, 31.2242, 20, 19.3, `${dates[3]}T15:18:00Z`, 30.0566, 31.2243, 15, 7.1, `${dates[3]}T18:00:00Z`, 162, 'late', null);

    db.prepare(`
      INSERT INTO attendance_audit_logs (attendance_id, old_status, new_status, old_checkin_at, new_checkin_at, modified_by, reason)
      VALUES (?, 'pending_review', 'present', ?, ?, ?, 'Verified GPS calibration by Head Coach')
    `).run(att1, `${dates[0]}T08:52:00Z`, `${dates[0]}T08:52:00Z`, uAdmin);

    // 11. Courses & Lessons
    const insertCourse = db.prepare(`
      INSERT INTO courses (title, title_ar, slug, description, description_ar, thumbnail, level, category, coach_id, duration_hours, lessons_count, price, is_free, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', datetime('now'))
    `);
    const course1 = Number(insertCourse.run(
      'Competitive Freestyle Mastery', 'إتقان السباحة الحرة التنافسية', 'competitive-freestyle-mastery',
      'High-elbow catch mechanics, bilateral breathing rhythm, and race-pace flip turns led by Capt. Mansour.',
      'ميكانيكا السحب العالي، وتنفس الجانبين الإيقاعي، والدوران السريع بإشراف كابتن منصور.',
      '/src/assets/images/course_competitive_freestyle_1796154220506.jpg',
      'competitive', 'Freestyle', cHead, 24, 4, 1800, 0
    ).lastInsertRowid);

    const course2 = Number(insertCourse.run(
      'Junior Academy Foundations', 'تأسيس أكاديمية الناشئين', 'junior-academy-foundations',
      'Confidence in deep water, streamlined body position, flutter kick power, and safety fundamentals for ages 5-12.',
      'الثقة في المياه العميقة، والانسيابية الصحيحة، وقوة ركل الأرجل، وأساسيات الأمان للأعمار من 5 إلى 12 سنة.',
      '/src/assets/images/course_kids_academy_1796154222084.jpg',
      'beginner', 'Youth Foundations', c2, 16, 3, 1200, 0
    ).lastInsertRowid);

    const course3 = Number(insertCourse.run(
      'Butterfly & Undulation Mechanics', 'ميكانيكا سباحة الفراشة والتموج', 'butterfly-undulation-mechanics',
      'Core-driven dolphin kick timing, double-arm recovery, and breathing synchronization for intermediate/advanced swimmers.',
      'توقيت ضربة الدولفين من الجذع، واسترجاع الذراعين، وتنسيق التنفس للمستويات المتوسطة والمتقدمة.',
      '/src/assets/images/gallery_training_camp_1796154222152.jpg',
      'advanced', 'Butterfly', cHead, 18, 3, 1650, 0
    ).lastInsertRowid);

    const course4 = Number(insertCourse.run(
      'Water Safety & Breathing Fundamentals', 'أساسيات الأمان المائي والتنفس الصحيح', 'water-safety-breathing-fundamentals',
      'Free introductory course covering exhale control, buoyancy balance, and panic-free pool entry.',
      'دورة تمهيدية مجانية تغطي التحكم في الزفير، والطفو المتوازن، والنزول الآمن للمسبح.',
      '/src/assets/images/hero_swimming_pool_1796154219514.jpg',
      'beginner', 'Fundamentals', c2, 6, 2, 0, 1
    ).lastInsertRowid);

    const insertLesson = db.prepare(`
      INSERT INTO course_lessons (course_id, title, title_ar, description, description_ar, lesson_order, duration_minutes, pdf_url, is_free_preview)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const l1 = Number(insertLesson.run(course1, 'Streamline & Body Rotation Axis', 'الانسيابية ومحور دوران الجسم', 'Core alignment drills off the wall.', 'تمارين استقامة الجسم عند الدفع من الحائط.', 1, 45, '/docs/freestyle-axis-guide.pdf', 1).lastInsertRowid);
    const l2 = Number(insertLesson.run(course1, 'High-Elbow Early Vertical Forearm', 'الكوع المرتفع والقبضة العمودية المبكرة', 'Maximizing propulsion without shoulder strain.', 'تعظيم الدفع الأمامي مع حماية مفصل الكتف.', 2, 50, '/docs/evf-catch-workbook.pdf', 0).lastInsertRowid);
    const l3 = Number(insertLesson.run(course1, 'Explosive Tumble Turns', 'الدوران السريع والانطلاق الانفجاري', 'Timing the approach stroke and underwater dolphin kicks.', 'ضبط توقيت آخر ضربة والدفع تحت الماء.', 3, 45, null, 0).lastInsertRowid);
    const l4 = Number(insertLesson.run(course1, 'Race Pace Threshold Sets', 'مجموعات تحمل سرعة السباق', 'Structured 100m & 200m pace intervals.', 'تنظيم مسافات 100 و200 متر حسب سرعة البطولة.', 4, 60, null, 0).lastInsertRowid);

    const l5 = Number(insertLesson.run(course2, 'Bubble Control & Submerged Gliding', 'التحكم في التنفس والانزلاق المائي', 'Gentle introduction to exhaling underwater.', 'تدريب تدريجي على الزفير الهادئ تحت الماء.', 1, 40, null, 1).lastInsertRowid);
    const l6 = Number(insertLesson.run(course2, 'Hip-Driven Flutter Kick', 'ركلة الأرجل من مفصل الحوض', 'Eliminating knee-bend drag with kickboard sets.', 'التخلص من ثني الركبة عبر تدريبات اللوحة.', 2, 45, null, 0).lastInsertRowid);
    const l7 = Number(insertLesson.run(course2, 'Backstroke Balance & Head Stability', 'توازن سباحة الظهر وثبات الرأس', 'Keeping ears submerged and hips high.', 'الحفاظ على استقرار الرأس وارتفاع الحوض.', 3, 45, null, 0).lastInsertRowid);

    const l8 = Number(insertLesson.run(course3, 'Chest Press & Dolphin Wave', 'ضغط الصدر وموجة الدولفين', 'Initiating undulation from the sternum.', 'بدء الموجة الانسيابية من منطقة الصدر.', 1, 50, null, 1).lastInsertRowid);
    const l9 = Number(insertLesson.run(course4, 'Floatation & Relaxed Exhale', 'الطفو والزفير المريح', 'Building natural buoyancy.', 'بناء الثقة والطفو الطبيعي.', 1, 30, null, 1).lastInsertRowid);

    // 12. Videos (Public & Course-Only)
    const insertVideo = db.prepare(`
      INSERT INTO course_videos (title, title_ar, description, description_ar, thumbnail, video_url, provider, duration_seconds, category, course_id, lesson_id, visibility, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')
    `);
    insertVideo.run(
      '5 Freestyle Catch Mistakes & Fixes', 'أهم 5 أخطاء في سحب السباحة الحرة وتصحيحها',
      'Underwater breakdown of elbow drop and crossover entry.',
      'تحليل تحت الماء لخطأ سقوط الكوع وتقاطع الذراع عند الدخول.',
      '/src/assets/images/course_competitive_freestyle_1796154220506.jpg',
      'https://www.youtube.com/watch?v=AQy_c30l6ls', 'youtube', 420, 'Freestyle', course1, l1, 'public'
    );
    insertVideo.run(
      'High-Elbow Catch Drill Progression', 'تدرج تمارين الكوع المرتفع',
      'Exclusive course drill session using snorkel and paddles.',
      'جلسة تمارين حصرية للمشتركين باستخدام أنبوب التنفس والزعانف اليدوية.',
      '/src/assets/images/hero_swimming_pool_1796154219514.jpg',
      'https://www.youtube.com/watch?v=T1oyAD3y6bE', 'youtube', 540, 'Swimming Techniques', course1, l2, 'course_only'
    );
    insertVideo.run(
      'Junior Kickboard Posture Guide', 'دليل وضعية لوحة السباحة للناشئين',
      'Teaching kids straight-leg hip kicks safely.',
      'تعليم الأطفال ركل الأرجل من الحوض بشكل آمن وسلس.',
      '/src/assets/images/course_kids_academy_1796154222084.jpg',
      'https://www.youtube.com/watch?v=5HLW2AI1Ink', 'youtube', 310, 'Training Exercises', course2, l5, 'public'
    );
    insertVideo.run(
      'Butterfly Breathing Rhythm Timing', 'توقيت التنفس في سباحة الفراشة',
      'Synchronizing the chin lift with the first kick.',
      'مزامنة رفع الذقن مع الضربة الأولى دون فقدان الزخم.',
      '/src/assets/images/gallery_training_camp_1796154222152.jpg',
      'https://vimeo.com/1084537', 'vimeo', 385, 'Butterfly', course3, l8, 'course_only'
    );
    insertVideo.run(
      'Competitive Flip Turn Speed Checklist', 'قائمة فحص سرعة الدوران التنافسي',
      'Tucking tight and streamlining off the push-off.',
      'تقليص زمن الدوران والانسياب القوي بعد الدفع.',
      '/src/assets/images/event_championship_1796154221859.jpg',
      'https://www.youtube.com/watch?v=2M0lP0xQ2L0', 'youtube', 295, 'Professional Training', course1, l3, 'public'
    );
    insertVideo.run(
      'Pre-Race Warmup & Mobility', 'الإحماء والمرونة قبل البطولات',
      'Dynamic shoulder activation on deck before diving.',
      'تنشيط الكتفين والمرونة الحركية على حافة المسبح قبل السباق.',
      '/src/assets/images/head_coach_mansour_1796154220093.jpg',
      'https://www.youtube.com/watch?v=9uK9eQ1mK4o', 'youtube', 260, 'Swimming Tips', null, null, 'public'
    );

    // 13. Enrollments & Progress
    const insertEnroll = db.prepare('INSERT INTO enrollments (trainee_id, course_id, status, certificate_code) VALUES (?, ?, ?, ?)');
    const e1 = Number(insertEnroll.run(t1, course2, 'active', null).lastInsertRowid);
    const e2 = Number(insertEnroll.run(t1, course4, 'completed', 'CM-2026-0041').lastInsertRowid);
    const e3 = Number(insertEnroll.run(t2, course1, 'active', null).lastInsertRowid);
    insertEnroll.run(t3, course2, 'active', null);
    insertEnroll.run(t4, course4, 'completed', 'CM-2026-0042');

    const insertProg = db.prepare('INSERT INTO course_progress (enrollment_id, lesson_id) VALUES (?, ?)');
    insertProg.run(e1, l5);
    insertProg.run(e1, l6);
    insertProg.run(e2, l9);
    insertProg.run(e3, l1);

    // 14. Events & Registrations
    const insertEvent = db.prepare(`
      INSERT INTO events (title, title_ar, description, description_ar, image, event_type, location_id, location_text, start_date, end_date, registration_deadline, capacity, fee, status, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', 1)
    `);
    const nextMonth = new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);
    const nextMonthEnd = new Date(Date.now() + 26 * 86400000).toISOString().slice(0, 10);
    const deadline1 = new Date(Date.now() + 18 * 86400000).toISOString().slice(0, 10);
    const laterDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);

    const ev1 = Number(insertEvent.run(
      'C.MANSOUR Winter Open Championship', 'بطولة كابتن منصور الشتوية المفتوحة',
      'Official 50m & 100m time trials across all four strokes with electronic touchpad timing and academy medals.',
      'تصفيات رسمية لمسافات 50 و100 متر في السباحات الأربع بالتوقيت الإلكتروني وميداليات الأكاديمية.',
      '/src/assets/images/event_championship_1796154221859.jpg', 'championship', loc1, 'Cairo Olympic Aquatic Complex',
      nextMonth, nextMonthEnd, deadline1, 120, 350
    ).lastInsertRowid);

    const ev2 = Number(insertEvent.run(
      'Intensive Freestyle & Turns Camp', 'معسكر إتقان السباحة الحرة والدوران',
      '3-day focused technical camp featuring underwater video feedback by Capt. Mansour and Capt. Tarek.',
      'معسكر فني مكثف لمدة 3 أيام يشمل التصوير والتحليل تحت الماء مع كابتن منصور وكابتن طارق.',
      '/src/assets/images/gallery_training_camp_1796154222152.jpg', 'training_camp', loc2, 'Gezira Sporting Pool',
      laterDate, laterDate, nextMonth, 30, 600
    ).lastInsertRowid);

    const ev3 = Number(insertEvent.run(
      'Junior Water Confidence Workshop', 'ورشة عمل ثقة الناشئين في الماء',
      'Interactive Saturday workshop for parents and young swimmers entering competitive squads.',
      'ورشة تفاعلية لأولياء الأمور والسباحين الصغار للانتقال إلى فرق البطولات.',
      '/src/assets/images/course_kids_academy_1796154222084.jpg', 'workshop', loc2, 'Gezira Sporting Pool',
      deadline1, deadline1, new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10), 40, 0
    ).lastInsertRowid);

    const insertEvReg = db.prepare('INSERT INTO event_registrations (event_id, trainee_id, status, reviewed_by, notes) VALUES (?, ?, ?, ?, ?)');
    insertEvReg.run(ev1, t1, 'approved', uAdmin, '50m Freestyle & 50m Backstroke');
    insertEvReg.run(ev1, t2, 'pending', null, '100m Freestyle');
    insertEvReg.run(ev2, t3, 'approved', uHead, 'Confirmed spot');
    insertEvReg.run(ev3, t1, 'approved', uAdmin, 'Attending with guardian');

    // 15. Articles & Swimming Tips
    const insertCat = db.prepare('INSERT INTO article_categories (name, name_ar, slug) VALUES (?, ?, ?)');
    const catTech = Number(insertCat.run('Technique', 'التكنيك والأداء', 'technique').lastInsertRowid);
    const catNutr = Number(insertCat.run('Nutrition & Recovery', 'التغذية والاستشفاء', 'nutrition').lastInsertRowid);
    const catTips = Number(insertCat.run('Swimming Tips', 'نصائح السباحة', 'tips').lastInsertRowid);

    const insertArt = db.prepare(`
      INSERT INTO articles (title, title_ar, slug, content, content_ar, excerpt, excerpt_ar, featured_image, category_id, author_id, is_tip, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', datetime('now'))
    `);
    insertArt.run(
      'Why Early Vertical Forearm Unlocks Faster Splits',
      'لماذا يضاعف الكوع المرتفع سرعة السباحة الحرة؟',
      'why-evf-unlocks-faster-splits',
      'Anchoring the forearm vertically early in the stroke turns your entire arm into an efficient paddle rather than slipping water downward. Practice sculling drills for 200m every warmup.',
      'تثبيت الساعد عمودياً في بداية ضربة الذراع يحوّل الذراع بالكامل إلى مجداف فعّال يدفع الماء للخلف بدلاً من تشتيت القوة للأسفل. خصص 200 متر لتمارين الإحساس بالماء في كل إحماء.',
      'Master the catch phase to cut stroke count per length.',
      'أتقن مرحلة المسك المائي لتقليل عدد الضربات في كل حارة.',
      '/src/assets/images/course_competitive_freestyle_1796154220506.jpg', catTech, uHead, 0
    );
    insertArt.run(
      'Hydration Between Double Training Sessions',
      'الترطيب والتغذية الذكية بين الحصص التدريبية المزدوجة',
      'hydration-between-double-sessions',
      'Swimmers lose significant electrolytes in heated pools without noticing sweat. Replenish fluids within 20 minutes after leaving the deck alongside balanced complex carbs.',
      'يفقد السباحون الأملاح المعدنية داخل المسابح الدافئة دون الشعور بالتعرق المباشر. احرص على تعويض السوائل خلال 20 دقيقة بعد الخروج من الماء مع وجبة متوازنة.',
      'Practical recovery checklist for competitive swimmers.',
      'خطة استشفاء عملية للسباحين في أيام التدريب المكثف.',
      '/src/assets/images/hero_swimming_pool_1796154219514.jpg', catNutr, uHead, 0
    );
    insertArt.run(
      'Tip: Exhale Steadily Underwater Before Turning to Breathe',
      'نصيحة ذهبية: أخرج الزفير تدريجياً تحت الماء قبل التنفس',
      'tip-exhale-steadily-underwater',
      'Holding your breath builds CO2 tension and forces you to rush the inhale. Let a steady stream of bubbles flow while your face is down so your breath side is pure inhale.',
      'حبس النفس يرفع التوتر ويضطرك للاستعجال عند أخذ الشهيق. أخرج تياراً هادئاً من الفقاعات أثناء وجود الوجه في الماء ليصبح وقت التنفس للشهيق الصافي فقط.',
      'Eliminate breathless fatigue in 50m and 100m repeats.',
      'تخلص من الإرهاق التنفسي في تكرارات 50 و100 متر.',
      '/src/assets/images/course_kids_academy_1796154222084.jpg', catTips, uHead, 1
    );
    insertArt.run(
      'Tip: Keep Your Gaze Downward to Lift Your Hips',
      'نصيحة سريعة: وجّه نظرك للأسفل ليرتفع الحوض تلقائياً',
      'tip-gaze-downward-hip-alignment',
      'Looking forward at the wall drops your hips and creates massive frontal drag. Keep the crown of your head pointing forward and eyes focused straight down at the black T-line.',
      'النظر للأمام نحو الحائط يسبب هبوط الحوض وزيادة مقاومة الماء. اجعل قمة الرأس متجهة للأمام وعينيك نحو الخط الأسود أسفل الحارة.',
      'Instant posture fix for smoother freestyle and butterfly.',
      'تصحيح فوري لوضع الجسم لسباحة أسرع وأقل مجهوداً.',
      '/src/assets/images/gallery_training_camp_1796154222152.jpg', catTips, uCoach1, 1
    );

    // 16. Announcements
    const insertAnn = db.prepare(`
      INSERT INTO announcements (title, title_ar, content, content_ar, audience, status, publish_date, created_by)
      VALUES (?, ?, ?, ?, ?, 'published', date('now'), ?)
    `);
    insertAnn.run(
      'Updated GPS Check-in Policy (15 Min Grace Period)',
      'تحديث سياسة تسجيل الحضور بالـ GPS (فترة سماح 15 دقيقة)',
      'All coaches must check in from inside the assigned pool perimeter using mobile/browser GPS within 30 minutes prior or 15 minutes after session start.',
      'يُرجى من جميع المدربين تسجيل الحضور من داخل نطاق المسبح المحدد عبر الـ GPS قبل الحصة بـ 30 دقيقة أو خلال 15 دقيقة من بدايتها.',
      'coaches', uAdmin
    );
    insertAnn.run(
      'Winter Open Championship Registration Now Open',
      'فتح باب التسجيل في بطولة كابتن منصور الشتوية',
      'Trainees can now register directly from their dashboard before the registration deadline. Limited heat lanes available.',
      'يمكن للمتدربين الآن التسجيل مباشرة من لوحة المتدرب قبل إغلاق باب التسجيل. الأماكن محدودة حسب الحارات.',
      'trainees', uHead
    );
    insertAnn.run(
      'New Heated Indoor Lanes at Cairo Olympic Complex',
      'افتتاح حارات تدريب إضافية مُدفأة بالمجمع الأولمبي',
      'Starting this week, evening advanced squads have access to lanes 4-8 with underwater camera review.',
      'ابتداءً من هذا الأسبوع، تتاح الحارات من 4 إلى 8 لفرق المستوى المتقدم مع متابعة التصوير تحت الماء.',
      'all', uHead
    );

    // 17. Galleries & Items
    const insertGal = db.prepare('INSERT INTO galleries (title, title_ar, category, description, description_ar, is_published) VALUES (?, ?, ?, ?, ?, ?)');
    const g1 = Number(insertGal.run('Olympic Complex Facilities', 'منشآت المجمع الأولمبي', 'Facilities', 'Inside C.MANSOUR flagship 50m pool.', 'جولة داخل حمام السباحة الأولمبي الرئيسي.', 1).lastInsertRowid);
    const g2 = Number(insertGal.run('Winter Training Camp Highlights', 'لقطات معسكر الإعداد الشتوي', 'Training', 'Technical drills and butterfly sets.', 'تمارين التكنيك وسباحة الفراشة.', 1).lastInsertRowid);
    const g3 = Number(insertGal.run('Championship Heat Starts', 'انطلاق سباقات البطولة', 'Championships', 'Academy swimmers on the starting blocks.', 'سباحو الأكاديمية على منصات الانطلاق.', 1).lastInsertRowid);

    const insertGItem = db.prepare('INSERT INTO gallery_items (gallery_id, media_type, url, caption, caption_ar, is_published) VALUES (?, ?, ?, ?, ?, 1)');
    insertGItem.run(g1, 'image', '/src/assets/images/hero_swimming_pool_1796154219514.jpg', 'Morning sunlight across the 50m Olympic lanes', 'أشعة الصباح على حارات المسبح الأولمبي 50 متر');
    insertGItem.run(g1, 'image', '/src/assets/images/head_coach_mansour_1796154220093.jpg', 'Capt. Mansour timing morning sprint intervals', 'كابتن منصور يتابع أزمنة الانطلاق الصباحية');
    insertGItem.run(g2, 'image', '/src/assets/images/course_competitive_freestyle_1796154220506.jpg', 'High-speed freestyle catch phase', 'لقطة عالية السرعة لمرحلة السحب في الحرة');
    insertGItem.run(g2, 'image', '/src/assets/images/course_kids_academy_1796154222084.jpg', 'Junior squad kickboard drill session', 'تدريب ركل الأرجل لفرقة الناشئين');
    insertGItem.run(g2, 'image', '/src/assets/images/gallery_training_camp_1796154222152.jpg', 'Synchronized butterfly lanes', 'تدريب متزامن لسباحة الفراشة');
    insertGItem.run(g3, 'image', '/src/assets/images/event_championship_1796154221859.jpg', '100m Freestyle championship dive start', 'انطلاق نهائي 100 متر سباحة حرة');

    // 18. Notifications
    const insertNotif = db.prepare('INSERT INTO notifications (user_id, title, title_ar, message, message_ar, type, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)');
    insertNotif.run(uHead, 'Today Schedule Active', 'جدول تدريب اليوم نشط', 'You have a live session scheduled at Cairo Olympic Aquatic Complex.', 'لديك حصة تدريبية مجدولة اليوم في المجمع الأولمبي بمدينة نصر.', 'schedule');
    insertNotif.run(uCoach1, 'GPS Attendance Reminder', 'تذكير تسجيل الحضور بالـ GPS', 'Remember to check in within 15 minutes of session start at Nasr City Pool.', 'تذكر تسجيل الحضور عبر الـ GPS خلال 15 دقيقة من بداية الحصة.', 'attendance');
    insertNotif.run(uTrainee1, 'Registration Approved', 'تمت الموافقة على التسجيل', 'Your registration for C.MANSOUR Winter Open Championship is approved.', 'تمت الموافقة على مشاركتك في بطولة كابتن منصور الشتوية.', 'event');

    // 19. System Settings
    const insertSetting = db.prepare('INSERT INTO system_settings (key, value) VALUES (?, ?)');
    insertSetting.run('academy_name', 'C.MANSOUR Swimming Academy');
    insertSetting.run('academy_name_ar', 'أكاديمية كابتن منصور للسباحة');
    insertSetting.run('contact_email', 'info@cmansour.com');
    insertSetting.run('contact_phone', '+20 100 112 2334');
    insertSetting.run('default_language', 'ar');
  });
}
