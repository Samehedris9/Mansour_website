import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../server/db.ts';
import { seedDatabase } from '../server/seed.ts';
import { createApp } from '../server/app.ts';
import { formatLocalDate, markExpiredSessionsAbsent } from '../server/services/gps.ts';

process.env.NODE_ENV = 'test';

const db = createDatabase(':memory:');
seedDatabase(db);
const app = createApp(db);

let server: http.Server;
let baseUrl = '';

async function reqJson(path: string, options: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const body = await res.json();
  return { status: res.status, body };
}

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('C.MANSOUR Swimming Academy API v1 Test Suite', () => {
  let adminToken = '';
  let coachToken = '';
  let traineeToken = '';

  it('Auth: Admin login succeeds and invalid password fails', async () => {
    const bad = await reqJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@cmansour.com', password: 'WrongPassword' }),
    });
    assert.equal(bad.status, 401);

    const ok = await reqJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@cmansour.com', password: 'ChangeMe@123' }),
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.data.token);
    adminToken = ok.body.data.token;

    const coachLogin = await reqJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'tarek@cmansour.com', password: 'Coach@123' }),
    });
    assert.equal(coachLogin.status, 200);
    coachToken = coachLogin.body.data.token;

    const traineeLogin = await reqJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'layla@cmansour.com', password: 'Trainee@123' }),
    });
    assert.equal(traineeLogin.status, 200);
    traineeToken = traineeLogin.body.data.token;
  });

  it('Authorization: Coach cannot create locations, assignments, or schedules', async () => {
    const r1 = await reqJson('/api/v1/locations', {
      method: 'POST',
      body: JSON.stringify({ name: 'Hack Pool', code: 'HACK-1', latitude: 30, longitude: 31 }),
    }, coachToken);
    assert.equal(r1.status, 403);

    const r2 = await reqJson('/api/v1/assignments', {
      method: 'POST',
      body: JSON.stringify({ coach_id: 2, location_id: 2 }),
    }, coachToken);
    assert.equal(r2.status, 403);

    const r3 = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({ coach_id: 2, location_id: 1, day_of_week: 5, start_time: '10:00', end_time: '12:00' }),
    }, coachToken);
    assert.equal(r3.status, 403);
  });

  it('Scheduling: Overlap detection rejects overlapping sessions & Exception preserves recurring schedule', async () => {
    const created = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        coach_id: 4, // Omar
        location_id: 3,
        day_of_week: 5,
        start_time: '10:00',
        end_time: '12:00',
      }),
    }, adminToken);
    assert.equal(created.status, 201);
    const schedId = created.body.data.id;

    const overlap = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        coach_id: 4,
        location_id: 3,
        day_of_week: 5,
        start_time: '11:00',
        end_time: '13:00',
      }),
    }, adminToken);
    assert.equal(overlap.status, 409);

    // Create exception for next Friday without altering recurring schedule
    const nextFriday = (() => {
      const d = new Date();
      while (d.getDay() !== 5) d.setDate(d.getDate() + 1);
      return formatLocalDate(d);
    })();

    const exc = await reqJson('/api/v1/schedule-exceptions', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        coach_id: 4,
        exception_date: nextFriday,
        exception_type: 'modify',
        override_location_id: 2,
        override_start_time: '11:30',
        override_end_time: '14:00',
        reason: 'Maintenance swap',
      }),
    }, adminToken);
    assert.equal(exc.status, 201);

    const resolved = await reqJson(`/api/v1/schedules/today?date=${nextFriday}&coach_id=4`, {}, adminToken);
    const modified = resolved.body.data.find((s: { schedule_id: number }) => s.schedule_id === schedId);
    assert.equal(modified.start_time, '11:30');
    assert.equal(modified.location_id, 2);

    // Confirm original recurring schedule untouched
    const recurringRow = db.prepare('SELECT start_time, location_id FROM coach_schedules WHERE id = ?').get(schedId) as { start_time: string; location_id: number };
    assert.equal(recurringRow.start_time, '10:00');
    assert.equal(recurringRow.location_id, 3);
  });

  it('GPS Attendance: Radius, Accuracy, Unassigned Pool, Grace Period (15m inclusive), Duplicate Check-In/Out, and Audit Log', async () => {
    const today = new Date();
    const todayStr = formatLocalDate(today);
    const dow = today.getDay();

    // Create clean test schedule for Coach Tarek (id=2) at Location 1 (30.0691, 31.3095, radius 200m) from 09:00 to 12:00
    const schedRes = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        coach_id: 2,
        location_id: 1,
        day_of_week: dow,
        start_time: '09:00',
        end_time: '12:00',
        grace_period: 15,
        early_checkin_window: 30,
      }),
    }, adminToken);
    assert.equal(schedRes.status, 201);
    const schedId = schedRes.body.data.id;

    // Also create a schedule for Coach Tarek at Location 2 (Gezira Pool - NOT assigned to Tarek!)
    const unassignedSched = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        coach_id: 2,
        location_id: 2,
        day_of_week: dow,
        start_time: '13:00',
        end_time: '15:00',
      }),
    }, adminToken);
    assert.equal(unassignedSched.status, 201);

    // 1. Trainee cannot check in
    const traineeAttempt = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({ schedule_id: schedId, latitude: 30.0691, longitude: 31.3095, accuracy: 15 }),
    }, traineeToken);
    assert.equal(traineeAttempt.status, 403);

    // 2. Unassigned location rejected
    const unassignedAttempt = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: unassignedSched.body.data.id,
        latitude: 30.0566,
        longitude: 31.2243,
        accuracy: 15,
        test_now: `${todayStr}T13:00:00`,
      }),
    }, coachToken);
    assert.equal(unassignedAttempt.status, 403);

    // 3. Outside radius rejected (2km away)
    const outsideAttempt = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        latitude: 30.0900,
        longitude: 31.3095,
        accuracy: 15,
        test_now: `${todayStr}T09:00:00`,
      }),
    }, coachToken);
    assert.equal(outsideAttempt.status, 422);

    // 4. Poor GPS accuracy (>150m) rejected
    const poorAccAttempt = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 250,
        test_now: `${todayStr}T09:00:00`,
      }),
    }, coachToken);
    assert.equal(poorAccAttempt.status, 422);

    // 5. Too early (08:15 when window opens at 08:30) rejected
    const tooEarly = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T08:15:00`,
      }),
    }, coachToken);
    assert.equal(tooEarly.status, 422);

    // 6. Grace period inclusive: 09:15 -> Present!
    const exactGrace = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T09:15:00`,
      }),
    }, coachToken);
    assert.equal(exactGrace.status, 201);
    assert.equal(exactGrace.body.data.status, 'present');
    const attId = exactGrace.body.data.id;

    // 7. Duplicate check-in rejected
    const dupIn = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: schedId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T09:16:00`,
      }),
    }, coachToken);
    assert.equal(dupIn.status, 409);

    // 8. Check-out at 12:05 calculates duration & blocks duplicate check-out
    const checkOut = await reqJson('/api/v1/attendance/check-out', {
      method: 'POST',
      body: JSON.stringify({
        attendance_id: attId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T12:05:00`,
      }),
    }, coachToken);
    assert.equal(checkOut.status, 200);
    assert.equal(checkOut.body.data.duration_minutes, 170);

    const dupOut = await reqJson('/api/v1/attendance/check-out', {
      method: 'POST',
      body: JSON.stringify({
        attendance_id: attId,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T12:10:00`,
      }),
    }, coachToken);
    assert.equal(dupOut.status, 409);

    // 9. Late check-in at 05:16 on another session -> 'late'
    const lateSched = await reqJson('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        coach_id: 2,
        location_id: 1,
        day_of_week: dow,
        start_time: '05:00',
        end_time: '07:00',
        grace_period: 15,
      }),
    }, adminToken);
    assert.equal(lateSched.status, 201);

    const lateIn = await reqJson('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({
        schedule_id: lateSched.body.data.id,
        latitude: 30.0691,
        longitude: 31.3095,
        accuracy: 12,
        test_now: `${todayStr}T05:16:00`,
      }),
    }, coachToken);
    assert.equal(lateIn.status, 201);
    assert.equal(lateIn.body.data.status, 'late');

    // 10. Manual Override creates immutable audit log
    const ov = await reqJson(`/api/v1/attendance/${lateIn.body.data.id}/override`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'present', reason: 'Excused traffic approved by Head Coach' }),
    }, adminToken);
    assert.equal(ov.status, 200);
    assert.equal(ov.body.data.status, 'present');

    const logs = await reqJson(`/api/v1/attendance/${lateIn.body.data.id}/audit-logs`, {}, adminToken);
    assert.equal(logs.status, 200);
    assert.equal(logs.body.data.length, 1);
    assert.equal(logs.body.data[0].old_status, 'late');
    assert.equal(logs.body.data[0].new_status, 'present');

    // 11. Absent sweeper does not mark before end time
    const beforeEnd = new Date(`${todayStr}T14:00:00`);
    markExpiredSessionsAbsent(db, beforeEnd);
    const notAbsentYet = db.prepare('SELECT id FROM coach_attendance WHERE schedule_id = ? AND attendance_date = ?').get(unassignedSched.body.data.id, todayStr);
    assert.equal(notAbsentYet, undefined);
  });

  it('Courses & Videos: Enrollment unlocks course_only videos', async () => {
    // Course 3 has a course_only video (id 4). Layla (traineeToken) is not enrolled in course 3 yet.
    const locked = await reqJson('/api/v1/videos/4', {}, traineeToken);
    assert.equal(locked.status, 403);

    const enroll = await reqJson('/api/v1/courses/3/enroll', { method: 'POST' }, traineeToken);
    assert.equal(enroll.status, 201);

    const unlocked = await reqJson('/api/v1/videos/4', {}, traineeToken);
    assert.equal(unlocked.status, 200);
    assert.ok(unlocked.body.data.video_url);
  });

  it('Events: Registration and Capacity limit validation', async () => {
    const evRes = await reqJson('/api/v1/events', {
      method: 'POST',
      body: JSON.stringify({
        title: '1-Spot Elite Clinic',
        title_ar: 'عيادة سباحة لمقعد واحد',
        event_type: 'workshop',
        start_date: '2026-12-25',
        end_date: '2026-12-25',
        registration_deadline: '2026-12-24',
        capacity: 1,
        fee: 0,
      }),
    }, adminToken);
    assert.equal(evRes.status, 201);
    const evId = evRes.body.data.id;

    // First trainee registers -> 201
    const reg1 = await reqJson(`/api/v1/events/${evId}/register`, { method: 'POST', body: JSON.stringify({}) }, traineeToken);
    assert.equal(reg1.status, 201);

    // Second trainee attempts -> 422 capacity full
    const t2Login = await reqJson('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'nour@cmansour.com', password: 'Trainee@123' }),
    });
    const reg2 = await reqJson(`/api/v1/events/${evId}/register`, { method: 'POST', body: JSON.stringify({}) }, t2Login.body.data.token);
    assert.equal(reg2.status, 422);
  });
});
