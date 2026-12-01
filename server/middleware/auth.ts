import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : RUNTIME_FALLBACK_SECRET;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  full_name_ar: string | null;
  role: 'super_admin' | 'head_coach' | 'coach' | 'trainee';
  coach_id: number | null;
  trainee_id: number | null;
  preferred_lang: 'ar' | 'en';
  avatar_url: string | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export function signAuthToken(userId: number, role: string): string {
  return jwt.sign({ sub: userId, role }, getJwtSecret(), { expiresIn: '24h' });
}

export function loadUserFromDb(db: DatabaseSync, userId: number): AuthUser | null {
  const row = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.full_name_ar, u.preferred_lang, u.avatar_url, u.status,
           r.slug as role,
           (SELECT c.id FROM coaches c WHERE c.user_id = u.id AND c.deleted_at IS NULL LIMIT 1) as coach_id,
           (SELECT t.id FROM trainees t WHERE t.user_id = u.id AND t.deleted_at IS NULL LIMIT 1) as trainee_id
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE u.id = ? AND u.deleted_at IS NULL AND u.status = 'active'
  `).get(userId) as (AuthUser & { status: string }) | undefined;

  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    full_name_ar: row.full_name_ar,
    role: row.role,
    coach_id: row.coach_id ?? null,
    trainee_id: row.trainee_id ?? null,
    preferred_lang: (row.preferred_lang === 'en' ? 'en' : 'ar'),
    avatar_url: row.avatar_url ?? null,
  };
}

export function extractOptionalAuth(db: DatabaseSync) {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice(7).trim();
      try {
        const decoded = jwt.verify(token, getJwtSecret()) as unknown as { sub: number };
        if (decoded && typeof decoded.sub === 'number') {
          const user = loadUserFromDb(db, decoded.sub);
          if (user) req.authUser = user;
        }
      } catch {
        // Invalid/expired optional token treated as unauthenticated visitor
      }
    }
    next();
  };
}

export function requireAuth(db: DatabaseSync) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ success: false, message: 'Authentication required', message_ar: 'يرجى تسجيل الدخول أولاً' });
      return;
    }
    const token = header.slice(7).trim();
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as unknown as { sub: number };
      const user = decoded && typeof decoded.sub === 'number' ? loadUserFromDb(db, decoded.sub) : null;
      if (!user) {
        res.status(401).json({ success: false, message: 'Invalid or inactive session', message_ar: 'الجلسة غير صالحة أو الحساب غير نشط' });
        return;
      }
      req.authUser = user;
      next();
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired token', message_ar: 'رمز الدخول غير صالح أو منتهي الصلاحية' });
    }
  };
}

export function requireRoles(...roles: Array<AuthUser['role']>) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ success: false, message: 'Authentication required', message_ar: 'يرجى تسجيل الدخول' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ success: false, message: 'Insufficient permissions', message_ar: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
      return;
    }
    next();
  };
}

// Lightweight sliding-window rate limiter per IP
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({ success: false, message: 'Too many requests, please wait.', message_ar: 'طلبات كثيرة جداً، يرجى المحاولة لاحقاً' });
      return;
    }
    list.push(now);
    hits.set(ip, list);
    next();
  };
}
