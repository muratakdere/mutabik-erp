import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OriginGuard } from './origin.guard';

function createContext(origin?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: origin ? { origin } : {} }),
    }),
  } as unknown as ExecutionContext;
}

describe('OriginGuard', () => {
  it('allows an origin from the configured allowlist', () => {
    const config = {
      get: jest.fn().mockReturnValue('http://localhost:3001'),
    } as unknown as ConfigService;
    const guard = new OriginGuard(config);

    expect(guard.canActivate(createContext('http://localhost:3001'))).toBe(true);
  });

  it('rejects an origin outside the configured allowlist', () => {
    const config = {
      get: jest.fn().mockReturnValue('http://localhost:3001'),
    } as unknown as ConfigService;
    const guard = new OriginGuard(config);

    expect(() => guard.canActivate(createContext('https://evil.example'))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects requests without an origin header', () => {
    const config = {
      get: jest.fn().mockReturnValue('http://localhost:3001'),
    } as unknown as ConfigService;
    const guard = new OriginGuard(config);

    expect(() => guard.canActivate(createContext())).toThrow(ForbiddenException);
  });
});
