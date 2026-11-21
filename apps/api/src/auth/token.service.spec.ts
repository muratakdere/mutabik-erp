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

  it('hashes a refresh token deterministically', () => {
    const service = new TokenService(configService);

    const firstHash = service.hashRefreshToken('refresh-token');
    const secondHash = service.hashRefreshToken('refresh-token');

    expect(firstHash).toHaveLength(64);
    expect(firstHash).toBe(secondHash);
    expect(firstHash).not.toBe('refresh-token');
  });
});
