import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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