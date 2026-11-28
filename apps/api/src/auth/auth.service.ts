import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, RoleKey } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { CompletePasswordResetDto } from './dto/complete-password-reset.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { PasswordService } from './password.service';
import { LoginResponse } from './types/login-response.type';
import { RegisterResponse } from './types/register-response.type';
import { TokenService } from './token.service';
import { AuthenticatedUser } from './types/authenticated-user.type';
import { EmailService } from './email.service';
import {
  EMAIL_VERIFICATION_TOKEN_TTL_MS,
  PASSWORD_RESET_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
} from './auth.constants';

export interface LoginMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export type LoginResult = LoginResponse & {
  refreshToken: string;
};

function createOrganizationSlug(organizationName: string): string {
  const namePart = organizationName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 55)
    .replace(/-$/g, '') || 'company';
  const uniquePart = randomUUID().replace(/-/g, '').slice(0, 16);

  return `${namePart}-${uniquePart}`;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly emailService: EmailService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const verificationToken = this.tokenService.createEmailVerificationToken();
    const tokenHash = this.tokenService.hashEmailVerificationToken(verificationToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_TTL_MS);

    try {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: dto.email },
        select: { id: true },
      });
      if (existingUser) {
        throw new ConflictException('An account with this email already exists.');
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.pendingRegistration.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        await tx.pendingRegistration.upsert({
          where: { email: dto.email },
          create: {
            email: dto.email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            organizationName: dto.organizationName,
            tokenHash,
            expiresAt,
          },
          update: {
            firstName: dto.firstName,
            lastName: dto.lastName,
            organizationName: dto.organizationName,
            tokenHash,
            expiresAt,
          },
        });
      });

      try {
        await this.emailService.sendVerificationEmail(
          dto.email,
          dto.firstName,
          verificationToken,
        );
        return { verificationEmailSent: true };
      } catch (error) {
        this.logger.error(
          'Verification email could not be sent after registration.',
          error instanceof Error ? error.stack : undefined,
        );
        return { verificationEmailSent: false };
      }
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }

  async getRegistrationDetails(token: string): Promise<{
    email: string;
    firstName: string;
    lastName: string;
    organizationName: string;
  }> {
    const tokenHash = this.tokenService.hashEmailVerificationToken(token);
    const registration = await this.prisma.pendingRegistration.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      select: {
        email: true,
        firstName: true,
        lastName: true,
        organizationName: true,
      },
    });
    if (!registration) {
      throw new BadRequestException('Verification link is invalid or expired.');
    }
    return registration;
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<{ message: string }> {
    const tokenHash = this.tokenService.hashEmailVerificationToken(dto.token);
    const now = new Date();
    const registration = await this.prisma.pendingRegistration.findFirst({
      where: { tokenHash, expiresAt: { gt: now } },
      select: { id: true, email: true },
    });
    if (!registration) {
      throw new BadRequestException('Verification link is invalid or expired.');
    }

    // Password is selected only after the mailbox owner has received the token.
    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      await this.prisma.$transaction(async (tx) => {
        // Atomic claim: two requests cannot consume the same pending registration.
        const claimed = await tx.pendingRegistration.deleteMany({
          where: { id: registration.id, tokenHash, expiresAt: { gt: now } },
        });
        if (claimed.count !== 1) {
          throw new BadRequestException('Verification link is invalid or expired.');
        }

        const user = await tx.user.create({
          data: {
            email: registration.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            emailVerifiedAt: now,
          },
        });
        const organization = await tx.organization.create({
          data: {
            name: dto.organizationName,
            slug: createOrganizationSlug(dto.organizationName),
          },
        });
        await tx.membership.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            role: RoleKey.OWNER,
          },
        });
      });
      return { message: 'E-posta doğrulandı. Şimdi giriş yapabilirsin.' };
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
  }

  async resendVerificationEmail(email: string): Promise<{ message: string }> {
    const genericResponse = {
      message: 'E-posta uygunsa yeni bir doğrulama bağlantısı gönderilecektir.',
    };
    const registration = await this.prisma.pendingRegistration.findUnique({
      where: { email },
      select: { id: true, email: true, firstName: true },
    });
    if (!registration) return genericResponse;

    const verificationToken = this.tokenService.createEmailVerificationToken();
    const tokenHash = this.tokenService.hashEmailVerificationToken(verificationToken);
    const now = new Date();
    await this.prisma.pendingRegistration.update({
      where: { id: registration.id },
      data: {
        tokenHash,
        expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TOKEN_TTL_MS),
      },
    });

    try {
      await this.emailService.sendVerificationEmail(
        registration.email,
        registration.firstName,
        verificationToken,
      );
    } catch (error) {
      this.logger.error(
        'Verification email resend failed.',
        error instanceof Error ? error.stack : undefined,
      );
    }

    return genericResponse;
  }
  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const response = {
      message: 'E-posta adresi uygunsa şifre sıfırlama bağlantısı gönderilecektir.',
    };
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, firstName: true, status: true, emailVerifiedAt: true },
    });
    if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) return response;

    const token = this.tokenService.createPasswordResetToken();
    const tokenHash = this.tokenService.hashPasswordResetToken(token);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

    try {
      await this.prisma.passwordResetToken.upsert({
        where: { userId: user.id },
        create: { userId: user.id, tokenHash, expiresAt },
        update: { tokenHash, expiresAt },
      });
      await this.emailService.sendPasswordResetEmail(user.email, user.firstName, token);
    } catch (error) {
      this.logger.error(
        'Password reset request could not be completed.',
        error instanceof Error ? error.stack : undefined,
      );
    }

    return response;
  }

  async completePasswordReset(
    dto: CompletePasswordResetDto,
  ): Promise<{ message: string; userId: string }> {
    const tokenHash = this.tokenService.hashPasswordResetToken(dto.token);
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    if (!resetToken) {
      throw new BadRequestException('Invalid or expired password reset link.');
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.passwordResetToken.deleteMany({
        where: { id: resetToken.id, tokenHash, expiresAt: { gt: now } },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset link.');
      }

      const updated = await tx.user.updateMany({
        where: { id: resetToken.userId, status: 'ACTIVE', emailVerifiedAt: { not: null } },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      if (updated.count !== 1) {
        throw new BadRequestException('Invalid or expired password reset link.');
      }

      await tx.refreshToken.updateMany({
        where: { userId: resetToken.userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    return { message: 'Password updated. Sign in again.', userId: resetToken.userId };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, status: true, emailVerifiedAt: true },
    });
    if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) {
      throw new UnauthorizedException('Authentication required.');
    }

    const matches = await this.passwordService.verify(dto.currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestException('Current password is incorrect.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must be different.');
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      // Both reset and authenticated change claim reset tokens before the user row.
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      const lockedUsers = await tx.$queryRaw<Array<{
        passwordHash: string;
        status: string;
        emailVerifiedAt: Date | null;
      }>>`
        SELECT "passwordHash", "status", "emailVerifiedAt"
        FROM "users" WHERE "id" = ${userId} FOR UPDATE
      `;
      const currentUser = lockedUsers[0];
      if (
        !currentUser ||
        currentUser.passwordHash !== user.passwordHash ||
        currentUser.status !== 'ACTIVE' ||
        !currentUser.emailVerifiedAt
      ) {
        throw new BadRequestException('Account changed. Sign in and try again.');
      }

      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return { message: 'Password changed. Sign in again.' };
  }

  async login(
    dto: LoginDto,
    metadata: LoginMetadata = {},
  ): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        memberships: {
          where: {
            status: 'ACTIVE',
            organization: { status: 'ACTIVE' },
          },
          include: { organization: true },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordMatches = await this.passwordService.verify(
      dto.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!user.emailVerifiedAt) {
      throw new ForbiddenException('Verify your email before signing in.');
    }

    const refreshToken = this.tokenService.createRefreshToken();
    const refreshTokenHash = this.tokenService.hashRefreshToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<Array<{
        passwordHash: string;
        authVersion: number;
        status: string;
        emailVerifiedAt: Date | null;
      }>>`
        SELECT "passwordHash", "authVersion", "status", "emailVerifiedAt"
        FROM "users" WHERE "id" = ${user.id} FOR UPDATE
      `;
      const currentUser = lockedUsers[0];
      if (
        !currentUser ||
        currentUser.passwordHash !== user.passwordHash ||
        currentUser.authVersion !== user.authVersion ||
        currentUser.status !== 'ACTIVE' ||
        !currentUser.emailVerifiedAt
      ) {
        throw new UnauthorizedException('Account changed during sign in. Please try again.');
      }

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          familyId: randomUUID(),
          tokenHash: refreshTokenHash,
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
          userAgent: metadata.userAgent,
          ipAddress: metadata.ipAddress,
        },
      });
    });

    const accessToken = this.tokenService.createAccessToken(user.id, user.authVersion);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      memberships: user.memberships.map((membership) => ({
        id: membership.id,
        organizationId: membership.organizationId,
        organizationName: membership.organization.name,
        organizationSlug: membership.organization.slug,
        role: membership.role,
      })),
    };
  }

  async refresh(
    refreshToken: string,
    metadata: LoginMetadata = {},
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const refreshTokenHash = this.tokenService.hashRefreshToken(refreshToken);

    const result = await this.prisma.$transaction(async (tx) => {
      const tokenOwner = await tx.refreshToken.findUnique({
        where: { tokenHash: refreshTokenHash },
        select: { userId: true },
      });
      if (!tokenOwner) {
        throw new UnauthorizedException('Invalid refresh token.');
      }
      // Serialize rotation and password reset on the same user row.
      await tx.$queryRaw`
        SELECT "id" FROM "users" WHERE "id" = ${tokenOwner.userId} FOR UPDATE
      `;
      const lockedTokens = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "refresh_tokens"
        WHERE "tokenHash" = ${refreshTokenHash}
        FOR UPDATE
      `;

      if (lockedTokens.length === 0) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      const storedToken = await tx.refreshToken.findUnique({
        where: { tokenHash: refreshTokenHash },
        include: { user: true },
      });

      if (
        !storedToken ||
        storedToken.expiresAt <= new Date() ||
        storedToken.user.status !== 'ACTIVE'
      ) {
        throw new UnauthorizedException('Invalid refresh token.');
      }

      if (storedToken.revokedAt) {
        await tx.refreshToken.updateMany({
          where: { familyId: storedToken.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return { kind: 'reused' as const };
      }

      const nextRefreshToken = this.tokenService.createRefreshToken();
      const nextRefreshTokenHash =
        this.tokenService.hashRefreshToken(nextRefreshToken);
      const nextTokenRecord = await tx.refreshToken.create({
        data: {
          userId: storedToken.userId,
          familyId: storedToken.familyId,
          tokenHash: nextRefreshTokenHash,
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
          userAgent: metadata.userAgent,
          ipAddress: metadata.ipAddress,
        },
      });

      await tx.refreshToken.update({
        where: { id: storedToken.id },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: nextTokenRecord.id,
        },
      });

      return {
        kind: 'rotated' as const,
        tokens: {
          accessToken: this.tokenService.createAccessToken(storedToken.userId, storedToken.user.authVersion),
          refreshToken: nextRefreshToken,
        },
      };
    });

    if (result.kind === 'reused') {
      throw new UnauthorizedException('Refresh token reuse detected.');
    }

    return result.tokens;
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) {
      return;
    }

    const refreshTokenHash = this.tokenService.hashRefreshToken(refreshToken);

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: refreshTokenHash,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async getCurrentUser(user: AuthenticatedUser): Promise<LoginResponse['user']> {
    const currentUser = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
      },
    });

    if (!currentUser || currentUser.status !== 'ACTIVE') {
      throw new UnauthorizedException('Authentication required.');
    }

    return {
      id: currentUser.id,
      email: currentUser.email,
      firstName: currentUser.firstName,
      lastName: currentUser.lastName,
    };
  }
  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    );
  }
}
