import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Request } from 'express';
import { TokenService } from './token.service';

function createContext(request: Request): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  it('rejects requests without a bearer token', async () => {
    const guard = new JwtAuthGuard({} as TokenService, {} as never);
    const request = { headers: {} } as unknown as Request;

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('stores the authenticated user on the request', async () => {
    const tokenService = {
      verifyAccessToken: jest.fn().mockReturnValue({ sub: 'user_1', authVersion: 0 }),
    } as unknown as TokenService;
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE', emailVerifiedAt: new Date(), authVersion: 0 }) } };
    const guard = new JwtAuthGuard(tokenService, prisma as never);
    const request = {
      headers: { authorization: 'Bearer valid-token' },
    } as unknown as Request & { user?: { id: string } };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'user_1' });
    expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('valid-token');
  });

  it('rejects invalid or expired tokens', async () => {
    const tokenService = {
      verifyAccessToken: jest.fn().mockImplementation(() => {
        throw new Error('invalid token');
      }),
    } as unknown as TokenService;
    const guard = new JwtAuthGuard(tokenService, {} as never);
    const request = {
      headers: { authorization: 'Bearer invalid-token' },
    } as unknown as Request;

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an access token issued before a password reset', async () => {
    const tokenService = { verifyAccessToken: jest.fn().mockReturnValue({ sub: 'user_1', authVersion: 0 }) };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE', emailVerifiedAt: new Date(), authVersion: 1 }) } };
    const guard = new JwtAuthGuard(tokenService as never, prisma as never);
    const request = { headers: { authorization: 'Bearer old-token' } } as unknown as Request;

    await expect(guard.canActivate(createContext(request))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
