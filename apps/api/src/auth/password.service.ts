import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keyLength: number,
) => Promise<Buffer>;

@Injectable()
export class PasswordService {
  private readonly keyLength = 64;
  private readonly saltLength = 16;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(this.saltLength).toString('hex');
    const derivedKey = await scryptAsync(password, salt, this.keyLength);

    return `scrypt$${salt}$${derivedKey.toString('hex')}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    const [algorithm, salt, hash] = storedHash.split('$');

    if (algorithm !== 'scrypt' || !salt || !hash) {
      return false;
    }

    const expectedKey = Buffer.from(hash, 'hex');
    const actualKey = await scryptAsync(password, salt, expectedKey.length);

    return (
      actualKey.length === expectedKey.length &&
      timingSafeEqual(actualKey, expectedKey)
    );
  }
}
