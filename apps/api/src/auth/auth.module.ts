import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { OriginGuard } from './origin.guard';
import { EmailService } from './email.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, OriginGuard, PasswordService, TokenService, EmailService],
  exports: [JwtAuthGuard, OriginGuard, TokenService, EmailService, PasswordService],
})
export class AuthModule {}
