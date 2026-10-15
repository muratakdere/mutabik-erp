import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sign } from 'jsonwebtoken';

@Injectable()
export class TokenService {
  constructor(private readonly configService: ConfigService) {}

  createAccessToken(userId: string): string {
    const secret =
      this.configService.get<string>('JWT_SECRET') ??
      'local-development-only-secret';

    return sign({ sub: userId }, secret, { expiresIn: '15m' });
  }
}