import 'server-only';

import { randomBytes } from 'node:crypto';

export const SESSION_IDLE_TIMEOUT_SECONDS = 30 * 60;
export const SESSION_ABSOLUTE_TIMEOUT_SECONDS = 12 * 60 * 60;

export type SessionRecord = {
  userId: string;
  encryptedTokens: string;
  accessTokenExpiresAt: number;
  activeOrganizationId: string | null;
  createdAt: number;
  lastSeenAt: number;
  absoluteExpiresAt: number;
};

export function createSessionId(): string {
  return randomBytes(32).toString('base64url');
}

export function getSessionTtlSeconds(
  session: Pick<SessionRecord, 'absoluteExpiresAt'>,
  now = Date.now(),
): number {
  const absoluteRemainingSeconds = Math.floor(
    (session.absoluteExpiresAt - now) / 1000,
  );

  return Math.max(
    0,
    Math.min(SESSION_IDLE_TIMEOUT_SECONDS, absoluteRemainingSeconds),
  );
}
