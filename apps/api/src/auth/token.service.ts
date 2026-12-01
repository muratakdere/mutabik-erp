import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { JwtPayload, sign, verify } from 'jsonwebtoken';

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  authVersion: number;
}

@Injectable()
export class TokenService {
  constructor(private readonly configService: ConfigService) {}

  private getJwtSecret(): string {
    const secret = this.configService.get<string>('JWT_SECRET');
    if (!secret?.trim()) {
      throw new Error('JWT_SECRET is required.');
    }
    return secret;
  }

  createAccessToken(userId: string, authVersion: number): string {
    return sign({ sub: userId, authVersion }, this.getJwtSecret(), { expiresIn: '15m' });
  }

  createRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  createEmailVerificationToken(): string {
    return randomBytes(32).toString('base64url');
  }

  createPasswordResetToken(): string {
    return randomBytes(32).toString('base64url');
  }

  createInvitationToken(): string {
    return randomBytes(32).toString('base64url');
  }

  hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  hashEmailVerificationToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  hashPasswordResetToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  hashInvitationToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    const payload = verify(token, this.getJwtSecret());

    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      !Number.isSafeInteger(payload.authVersion) ||
      payload.authVersion < 0
    ) {
      throw new Error('Invalid access token payload.');
    }

    return payload as AccessTokenPayload;
  }
}
