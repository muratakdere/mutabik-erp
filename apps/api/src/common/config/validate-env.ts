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
      'WEB_BASE_URL',
      'FRONTEND_ORIGINS',
    ]) {
      required(config, key);
    }
  }

  return config;
}
