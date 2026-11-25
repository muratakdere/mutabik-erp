if (process.env.REDIS_TEST_URL) {
  const url = new URL(process.env.REDIS_TEST_URL);
  if (
    url.protocol !== 'redis:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.pathname !== '/15'
  ) {
    throw new Error('Web integration tests require local Redis database 15.');
  }
  process.env.REDIS_URL = url.toString();
}

const testKey = new Uint8Array(32);
globalThis.crypto.getRandomValues(testKey);
process.env.SESSION_ENCRYPTION_KEY = Buffer.from(testKey).toString('base64');
