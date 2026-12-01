import { validateEnvironment } from './validate-env';

describe('validateEnvironment', () => {
  it('rejects a missing JWT secret in every environment', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'development' })).toThrow('JWT_SECRET is required.');
  });

  it('rejects a development JWT secret in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        JWT_SECRET: 'change-this-local-secret',
      }),
    ).toThrow('Production JWT_SECRET');
  });

  it('requires production connection and origin settings', () => {
    const config = { NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32) };
    expect(() => validateEnvironment(config)).toThrow('DATABASE_URL is required.');
  });

  it('accepts a fully configured production environment', () => {
    const config = {
      NODE_ENV: 'production',
      JWT_SECRET: 'a'.repeat(32),
      DATABASE_URL: 'postgresql://example.invalid/db',
      REDIS_URL: 'redis://example.invalid:6379',
      WEB_BASE_URL: 'https://example.com',
      FRONTEND_ORIGINS: 'https://example.com',
    };

    expect(validateEnvironment(config)).toBe(config);
  });
});
