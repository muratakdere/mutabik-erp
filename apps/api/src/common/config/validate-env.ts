function required(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${key} is required.`);
  }
  return value.trim();
}

export function validateEnvironment(config: Record<string, unknown>) {
  const jwtSecret = required(config, 'JWT_SECRET');

  if (config.NODE_ENV === 'production') {
    if (jwtSecret.length < 32 || jwtSecret === 'change-this-local-secret') {
      throw new Error(
        'Production JWT_SECRET must not use the local placeholder and must have at least 32 characters.',
      );
    }

    for (const key of [
      'DATABASE_URL',
      'REDIS_URL',
      'FRONTEND_ORIGINS',
    ]) {
      required(config, key);
    }

    const webBaseUrl = required(config, 'WEB_BASE_URL');
    let webUrl: URL;
    try {
      webUrl = new URL(webBaseUrl);
    } catch {
      throw new Error('Production WEB_BASE_URL must be a valid HTTPS URL.');
    }
    if (
      webUrl.protocol !== 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(webUrl.hostname)
    ) {
      throw new Error('Production WEB_BASE_URL must be a valid HTTPS URL.');
    }

    const smtpHost = required(config, 'EMAIL_SMTP_HOST').toLowerCase();
    if (['localhost', '127.0.0.1', '::1', 'mailpit'].includes(smtpHost)) {
      throw new Error('Production EMAIL_SMTP_HOST must be an external mail server.');
    }

    const smtpPort = Number(required(config, 'EMAIL_SMTP_PORT'));
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65_535) {
      throw new Error('EMAIL_SMTP_PORT must be a valid TCP port.');
    }

    required(config, 'EMAIL_SMTP_USER');
    required(config, 'EMAIL_SMTP_PASSWORD');
    const sender = required(config, 'EMAIL_FROM');
    if (sender.toLowerCase().includes('@mutabik.local')) {
      throw new Error('Production EMAIL_FROM must not use the local sender domain.');
    }
  }

  return config;
}
