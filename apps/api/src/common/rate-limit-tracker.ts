import { createHash } from 'node:crypto';
import { Request } from 'express';
import { TokenService } from '../auth/token.service';
import { REFRESH_TOKEN_COOKIE_NAME } from '../auth/auth.constants';
import { PrismaService } from './database/prisma.service';

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function createRateLimitTracker(
  tokenService: TokenService,
  prisma: PrismaService,
): (request: Request) => Promise<string> {
  return async (request) => {
    const ipTracker = `ip:${request.ip ?? request.socket.remoteAddress ?? 'unknown'}`;

    if (request.method === 'POST' && request.path === '/api/auth/login') {
      const email = (request.body as { email?: unknown } | undefined)?.email;
      return typeof email === 'string' && email.trim()
        ? `login:${hash(email.trim().toLowerCase())}`
        : ipTracker;
    }

    if (
      request.method === 'POST' &&
      (request.path === '/api/auth/refresh' || request.path === '/api/auth/logout')
    ) {
      const refreshToken = (request.cookies as Record<string, unknown> | undefined)?.[
        REFRESH_TOKEN_COOKIE_NAME
      ];
      if (typeof refreshToken !== 'string' || !refreshToken) return ipTracker;

      const tokenRecord = await prisma.refreshToken.findUnique({
        where: { tokenHash: tokenService.hashRefreshToken(refreshToken) },
        select: { userId: true },
      });
      return tokenRecord ? `user:${tokenRecord.userId}` : ipTracker;
    }

    const authorization = request.headers.authorization;
    if (authorization?.startsWith('Bearer ')) {
      try {
        const token = authorization.slice('Bearer '.length).trim();
        return `user:${tokenService.verifyAccessToken(token).sub}`;
      } catch {
        // Invalid bearer tokens are limited by source IP.
      }
    }

    return ipTracker;
  };
}
