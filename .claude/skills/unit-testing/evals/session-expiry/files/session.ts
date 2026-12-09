import { randomUUID } from 'node:crypto';

export interface Session {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export const SESSION_TTL_MS = 30 * 60 * 1000;

export function createSession(userId: string, ttlMs: number = SESSION_TTL_MS): Session {
  if (!userId.trim()) {
    throw new Error('userId is required');
  }
  if (ttlMs <= 0) {
    throw new Error('ttlMs must be positive');
  }
  const now = Date.now();
  return { id: randomUUID(), userId, createdAt: now, expiresAt: now + ttlMs };
}

export function isExpired(session: Session): boolean {
  return Date.now() >= session.expiresAt;
}

export function refreshSession(session: Session, ttlMs: number = SESSION_TTL_MS): Session {
  if (isExpired(session)) {
    throw new Error('cannot refresh an expired session');
  }
  return { ...session, expiresAt: Date.now() + ttlMs };
}

export function describeRemaining(session: Session): string {
  const ms = session.expiresAt - Date.now();
  if (ms <= 0) return 'expired';
  const minutes = Math.ceil(ms / 60000);
  return `${minutes} min left (since ${new Date(session.createdAt).toISOString()})`;
}
