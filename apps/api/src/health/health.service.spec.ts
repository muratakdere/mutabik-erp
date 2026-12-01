import Redis from 'ioredis';
import { PrismaService } from '../common/database/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const queryRaw = jest.fn();
  const ping = jest.fn();
  const disconnect = jest.fn();
  const service = new HealthService(
    { $queryRaw: queryRaw } as unknown as PrismaService,
    { ping, disconnect } as unknown as Redis,
  );

  beforeEach(() => {
    queryRaw.mockReset();
    ping.mockReset();
    disconnect.mockReset();
    ping.mockResolvedValue('PONG');
  });

  it('returns service health status', () => {
    expect(service.getHealth()).toEqual({
      status: 'ok',
      service: 'mutabik-api',
    });
  });

  it('reports ready when PostgreSQL and Redis respond', async () => {
    queryRaw.mockResolvedValue([1]);

    await expect(service.getReadiness()).resolves.toEqual({
      status: 'ok',
      service: 'mutabik-api',
      dependencies: { database: 'ok', redis: 'ok' },
    });
  });

  it('returns 503 without exposing database details', async () => {
    queryRaw.mockRejectedValue(new Error('database connection details'));

    await expect(service.getReadiness()).rejects.toMatchObject({
      status: 503,
      response: {
        status: 'unavailable',
        service: 'mutabik-api',
        dependencies: { database: 'unavailable', redis: 'ok' },
      },
    });
  });

  it('returns 503 when Redis is unavailable', async () => {
    queryRaw.mockResolvedValue([1]);
    ping.mockRejectedValue(new Error('Redis connection details'));

    await expect(service.getReadiness()).rejects.toMatchObject({
      status: 503,
      response: {
        status: 'unavailable',
        service: 'mutabik-api',
        dependencies: { database: 'ok', redis: 'unavailable' },
      },
    });
  });

  it('closes its Redis connection on shutdown', () => {
    service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
