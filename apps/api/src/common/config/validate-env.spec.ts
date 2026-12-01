import { validateEnvironment } from './validate-env';

describe('validateEnvironment', () => {
  const productionConfig = {
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(32),
    DATABASE_URL: 'postgresql://example.invalid/db',
    REDIS_URL: 'redis://example.invalid:6379',
    WEB_BASE_URL: 'https://mutabik.example',
    FRONTEND_ORIGINS: 'https://mutabik.example',
    EMAIL_SMTP_HOST: 'smtp.resend.com',
    EMAIL_SMTP_PORT: '465',
    EMAIL_SMTP_USER: 'resend',
    EMAIL_SMTP_PASSWORD: 'test-only-secret',
    EMAIL_FROM: 'Mutabık <no-reply@mutabik.example>',
  };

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
    expect(validateEnvironment(productionConfig)).toBe(productionConfig);
  });

  it('rejects a local link in production email', () => {
    expect(() =>
      validateEnvironment({ ...productionConfig, WEB_BASE_URL: 'http://localhost:3001' }),
    ).toThrow('Production WEB_BASE_URL');
  });

  it('rejects local SMTP transport in production', () => {
    expect(() =>
      validateEnvironment({ ...productionConfig, EMAIL_SMTP_HOST: 'mailpit' }),
    ).toThrow('Production EMAIL_SMTP_HOST');
  });

  it('requires SMTP credentials in production', () => {
    expect(() =>
      validateEnvironment({ ...productionConfig, EMAIL_SMTP_PASSWORD: '' }),
    ).toThrow('EMAIL_SMTP_PASSWORD is required.');
  });

  it('rejects an invalid SMTP port and local sender', () => {
    expect(() =>
      validateEnvironment({ ...productionConfig, EMAIL_SMTP_PORT: 'not-a-port' }),
    ).toThrow('EMAIL_SMTP_PORT must be a valid TCP port.');
    expect(() =>
      validateEnvironment({ ...productionConfig, EMAIL_FROM: 'Mutabık <no-reply@mutabik.local>' }),
    ).toThrow('Production EMAIL_FROM');
  });
});
