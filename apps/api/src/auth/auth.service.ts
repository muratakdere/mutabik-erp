import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, RoleKey } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../common/database/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { PasswordService } from './password.service';
import { LoginResponse } from './types/login-response.type';
import { RegisterResponse } from './types/register-response.type';
import { TokenService } from './token.service';
import { AuthenticatedUser } from './types/authenticated-user.type';
import {
  REFRESH_TOKEN_TTL_MS,
} from './auth.constants';

export interface LoginMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export type LoginResult = LoginResponse & {
  refreshToken: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const passwordHash = await this.passwordService.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
          },
        });

        const organization = await tx.organization.create({
          data: {
            name: dto.organizationName,
            slug: dto.organizationSlug,
          },
        });

        const membership = await tx.membership.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            role: RoleKey.OWNER,
          },
        });

        return {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
          },
          organization: {
            id: organization.id,
            name: organization.name,
            slug: organization.slug,
          },
          membership: {
            id: membership.id,
            role: membership.role,
          },
        };
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Email or organization slug already exists.');
      }

      throw error;
    }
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

    const accessToken = this.tokenService.createAccessToken(user.id);
    const refreshToken = this.tokenService.createRefreshToken();
    const refreshTokenHash = this.tokenService.hashRefreshToken(refreshToken);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: refreshTokenHash,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
      },
    });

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
          accessToken: this.tokenService.createAccessToken(storedToken.userId),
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
