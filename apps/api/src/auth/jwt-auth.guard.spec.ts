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
  it('rejects requests without a bearer token', () => {
    const guard = new JwtAuthGuard({} as TokenService);
    const request = { headers: {} } as unknown as Request;

    expect(() => guard.canActivate(createContext(request))).toThrow(
      UnauthorizedException,
    );
  });

  it('stores the authenticated user on the request', () => {
    const tokenService = {
      verifyAccessToken: jest.fn().mockReturnValue({ sub: 'user_1' }),
    } as unknown as TokenService;
    const guard = new JwtAuthGuard(tokenService);
    const request = {
      headers: { authorization: 'Bearer valid-token' },
    } as unknown as Request & { user?: { id: string } };

    expect(guard.canActivate(createContext(request))).toBe(true);
    expect(request.user).toEqual({ id: 'user_1' });
    expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('valid-token');
  });

  it('rejects invalid or expired tokens', () => {
    const tokenService = {
      verifyAccessToken: jest.fn().mockImplementation(() => {
        throw new Error('invalid token');
      }),
    } as unknown as TokenService;
    const guard = new JwtAuthGuard(tokenService);
    const request = {
      headers: { authorization: 'Bearer invalid-token' },
    } as unknown as Request;

    expect(() => guard.canActivate(createContext(request))).toThrow(
      UnauthorizedException,
    );
  });
});
