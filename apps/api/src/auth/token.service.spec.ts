import { ConfigService } from '@nestjs/config';
import { TokenService } from './token.service';

describe('TokenService', () => {
  const configService = {
    get: jest.fn().mockReturnValue('test-secret'),
  } as unknown as ConfigService;

  it('creates opaque refresh tokens', () => {
    const service = new TokenService(configService);

    const firstToken = service.createRefreshToken();
    const secondToken = service.createRefreshToken();

    expect(firstToken).toHaveLength(64);
    expect(secondToken).toHaveLength(64);
    expect(firstToken).not.toBe(secondToken);
  });

  it('includes the user auth version in access tokens', () => {
    const service = new TokenService(configService);
    const token = service.createAccessToken('user_1', 2);
    expect(service.verifyAccessToken(token)).toEqual(expect.objectContaining({ sub: 'user_1', authVersion: 2 }));
  });

  it('refuses to sign a token without a JWT secret', () => {
    const service = new TokenService({ get: () => undefined } as unknown as ConfigService);
    expect(() => service.createAccessToken('user_1', 0)).toThrow('JWT_SECRET is required.');
  });

  it('hashes a refresh token deterministically', () => {
    const service = new TokenService(configService);

    const firstHash = service.hashRefreshToken('refresh-token');
    const secondHash = service.hashRefreshToken('refresh-token');

    expect(firstHash).toHaveLength(64);
    expect(firstHash).toBe(secondHash);
    expect(firstHash).not.toBe('refresh-token');
  });

  it('creates high-entropy email verification tokens and stores only their hash', () => {
    const service = new TokenService(configService);
    const firstToken = service.createEmailVerificationToken();
    const secondToken = service.createEmailVerificationToken();
    const tokenHash = service.hashEmailVerificationToken(firstToken);

    expect(firstToken).toHaveLength(43);
    expect(secondToken).not.toBe(firstToken);
    expect(tokenHash).toHaveLength(64);
    expect(tokenHash).not.toBe(firstToken);
    expect(service.hashEmailVerificationToken(firstToken)).toBe(tokenHash);
  });
});
