import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { JwtPayload, sign, verify } from 'jsonwebtoken';

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
}

@Injectable()
export class TokenService {
  constructor(private readonly configService: ConfigService) {}

  createAccessToken(userId: string): string {
    const secret =
      this.configService.get<string>('JWT_SECRET') ??
      'local-development-only-secret';

    return sign({ sub: userId }, secret, { expiresIn: '15m' });
  }

  createRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    const secret =
      this.configService.get<string>('JWT_SECRET') ??
      'local-development-only-secret';
    const payload = verify(token, secret);

    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      throw new Error('Invalid access token payload.');
    }

    return payload as AccessTokenPayload;
  }
}
