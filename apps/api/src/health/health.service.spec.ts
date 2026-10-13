import { HealthService } from './health.service';

describe('HealthService', () => {
  it('returns service health status', () => {
    const service = new HealthService();

    expect(service.getHealth()).toEqual({
      status: 'ok',
      service: 'mutabik-api',
    });
  });
});
