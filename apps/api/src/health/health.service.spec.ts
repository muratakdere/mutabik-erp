import { PrismaService } from '../common/database/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const queryRaw = jest.fn();
  const service = new HealthService({ $queryRaw: queryRaw } as unknown as PrismaService);

  beforeEach(() => queryRaw.mockReset());

  it('returns service health status', () => {
    expect(service.getHealth()).toEqual({
      status: 'ok',
      service: 'mutabik-api',
    });
  });

  it('reports ready when PostgreSQL responds', async () => {
    queryRaw.mockResolvedValue([1]);

    await expect(service.getReadiness()).resolves.toEqual({
      status: 'ok',
      service: 'mutabik-api',
      dependencies: { database: 'ok' },
    });
  });

  it('returns 503 without exposing database details', async () => {
    queryRaw.mockRejectedValue(new Error('database connection details'));

    await expect(service.getReadiness()).rejects.toMatchObject({
      status: 503,
      response: {
        status: 'unavailable',
        service: 'mutabik-api',
        dependencies: { database: 'unavailable' },
      },
    });
  });
});
