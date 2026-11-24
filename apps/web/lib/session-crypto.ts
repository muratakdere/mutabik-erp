import 'server-only';

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
};

const ENVELOPE_VERSION = 'v1';

function getEncryptionKey(): Buffer {
  const encodedKey = process.env.SESSION_ENCRYPTION_KEY;

  if (!encodedKey) {
    throw new Error('SESSION_ENCRYPTION_KEY is required.');
  }

  const key = Buffer.from(encodedKey, 'base64');

  if (key.length !== 32) {
    throw new Error('SESSION_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  }

  return key;
}

export function encryptSessionTokens(tokens: SessionTokens): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(tokens), 'utf8'),
    cipher.final(),
  ]);

  return [
    ENVELOPE_VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

export function decryptSessionTokens(envelope: string): SessionTokens {
  const [version, encodedIv, encodedTag, encodedCiphertext] = envelope.split('.');

  if (
    version !== ENVELOPE_VERSION ||
    !encodedIv ||
    !encodedTag ||
    !encodedCiphertext
  ) {
    throw new Error('Invalid encrypted session token payload.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');

  return JSON.parse(plaintext) as SessionTokens;
}
