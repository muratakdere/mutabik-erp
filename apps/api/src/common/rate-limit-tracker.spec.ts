import { Request } from 'express';
import { TokenService } from '../auth/token.service';
import { PrismaService } from './database/prisma.service';
import { createRateLimitTracker } from './rate-limit-tracker';

function request(overrides: Record<string, unknown>): Request {
  return {
    ip: '10.0.0.5',
    method: 'GET',
    path: '/api/dashboard/summary',
    body: {},
    cookies: {},
    headers: {},
    ...overrides,
  } as unknown as Request;
}

describe('createRateLimitTracker', () => {
  const verifyAccessToken = jest.fn((token: string) => {
    if (token === 'valid-alice') return { sub: 'alice' };
    if (token === 'valid-veli') return { sub: 'veli' };
    throw new Error('Invalid access token');
  });
  const hashRefreshToken = jest.fn((token: string) => `hash-${token}`);
  const findUnique = jest.fn(async ({ where }: { where: { tokenHash: string } }) => {
    if (where.tokenHash === 'hash-refresh-alice' || where.tokenHash === 'hash-rotated-alice') {
      return { userId: 'alice' };
    }
    if (where.tokenHash === 'hash-refresh-veli') return { userId: 'veli' };
    return null;
  });
  const tracker = createRateLimitTracker(
    { verifyAccessToken, hashRefreshToken } as unknown as TokenService,
    { refreshToken: { findUnique } } as unknown as PrismaService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('separates authenticated users even when they share the BFF IP', async () => {
    const alice = await tracker(request({ headers: { authorization: 'Bearer valid-alice' } }));
    const veli = await tracker(request({ headers: { authorization: 'Bearer valid-veli' } }));

    expect(alice).toBe('user:alice');
    expect(veli).toBe('user:veli');
  });

  it('limits login attempts by normalized account rather than shared BFF IP', async () => {
    const login = (email: string) =>
      request({ method: 'POST', path: '/api/auth/login', body: { email } });

    expect(await tracker(login(' ALI@example.com '))).toBe(
      await tracker(login('ali@example.com')),
    );
    expect(await tracker(login('veli@example.com'))).not.toBe(
      await tracker(login('ali@example.com')),
    );
    expect(await tracker(login(''))).toBe('ip:10.0.0.5');
  });

  it('limits known refresh tokens by their owner, including after rotation', async () => {
    const refresh = (token: string) => request({
      method: 'POST',
      path: '/api/auth/refresh',
      cookies: { refresh_token: token },
    });
    const result = await tracker(refresh('refresh-alice'));

    expect(result).toBe('user:alice');
    expect(await tracker(refresh('rotated-alice'))).toBe(result);
    expect(await tracker(refresh('refresh-veli'))).toBe('user:veli');
    expect(findUnique).toHaveBeenCalledWith({
      where: { tokenHash: 'hash-refresh-alice' },
      select: { userId: true },
    });
  });

  it('falls back to IP for invalid bearer and unknown refresh tokens', async () => {
    expect(await tracker(request({
      headers: { authorization: 'Bearer forged-user-id' },
    }))).toBe('ip:10.0.0.5');
    expect(await tracker(request({
      method: 'POST',
      path: '/api/auth/refresh',
      cookies: { refresh_token: 'unknown' },
    }))).toBe('ip:10.0.0.5');
  });
});
