import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma, RoleKey } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

describe('AuthService', () => {
  const registerDto = {
    email: 'founder@mutabik.test',
    password: 'strong-password',
    firstName: 'Murat',
    lastName: 'Akdere',
    organizationName: 'Mutabik Demo',
    organizationSlug: 'mutabik-demo',
  };

  it('creates user, organization, and owner membership in a transaction', async () => {
    const tx = {
      user: {
        create: jest.fn().mockResolvedValue({
          id: 'user_1',
          email: registerDto.email,
          firstName: registerDto.firstName,
          lastName: registerDto.lastName,
        }),
      },
      organization: {
        create: jest.fn().mockResolvedValue({
          id: 'org_1',
          name: registerDto.organizationName,
          slug: registerDto.organizationSlug,
        }),
      },
      membership: {
        create: jest.fn().mockResolvedValue({
          id: 'membership_1',
          role: RoleKey.OWNER,
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;

    const passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
    } as unknown as PasswordService;

    const service = new AuthService(prisma, passwordService, { createAccessToken: jest.fn() } as never);

    const result = await service.register(registerDto);

    expect(passwordService.hash).toHaveBeenCalledWith(registerDto.password);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        email: registerDto.email,
        passwordHash: 'hashed-password',
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
    });
    expect(tx.organization.create).toHaveBeenCalledWith({
      data: {
        name: registerDto.organizationName,
        slug: registerDto.organizationSlug,
      },
    });
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        userId: 'user_1',
        role: RoleKey.OWNER,
      },
    });
    expect(result).toEqual({
      user: {
        id: 'user_1',
        email: registerDto.email,
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
      organization: {
        id: 'org_1',
        name: registerDto.organizationName,
        slug: registerDto.organizationSlug,
      },
      membership: {
        id: 'membership_1',
        role: RoleKey.OWNER,
      },
    });
  });

  it('returns an access token and active memberships after a successful login', async () => {
    const user = {
      id: 'user_1',
      email: registerDto.email,
      passwordHash: 'stored-hash',
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      status: 'ACTIVE',
      memberships: [
        {
          id: 'membership_1',
          organizationId: 'org_1',
          role: RoleKey.OWNER,
          organization: { name: 'Mutabik Demo', slug: 'mutabik-demo' },
        },
      ],
    };
    const tokenService = {
      createAccessToken: jest.fn().mockReturnValue('access-token'),
      createRefreshToken: jest.fn().mockReturnValue('refresh-token'),
      hashRefreshToken: jest.fn().mockReturnValue('refresh-token-hash'),
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user) },
      refreshToken: { create: jest.fn().mockResolvedValue({ id: 'token_1' }) },
    };
    const passwordService = { verify: jest.fn().mockResolvedValue(true) };
    const service = new AuthService(
      prisma as never,
      passwordService as never,
      tokenService as never,
    );

    const result = await service.login({
      email: registerDto.email,
      password: registerDto.password,
    });

    expect(tokenService.createAccessToken).toHaveBeenCalledWith('user_1');
    expect(tokenService.createRefreshToken).toHaveBeenCalledTimes(1);
    expect(tokenService.hashRefreshToken).toHaveBeenCalledWith('refresh-token');
    expect(prisma.refreshToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user_1',
          tokenHash: 'refresh-token-hash',
        }),
      }),
    );
    expect(result.accessToken).toBe('access-token');
    expect(result.memberships[0].organizationSlug).toBe('mutabik-demo');
  });

  it('rejects invalid credentials with a generic unauthorized error', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      { createAccessToken: jest.fn() } as never,
    );

    await expect(
      service.login({ email: registerDto.email, password: registerDto.password }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotates a valid refresh token inside a transaction', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'refresh_1' }]),
      refreshToken: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'refresh_1',
          userId: 'user_1',
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: { status: 'ACTIVE' },
        }),
        create: jest.fn().mockResolvedValue({ id: 'refresh_2' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    };
    const tokenService = {
      hashRefreshToken: jest.fn().mockReturnValue('old-hash'),
      createRefreshToken: jest.fn().mockReturnValue('new-refresh-token'),
      createAccessToken: jest.fn().mockReturnValue('new-access-token'),
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      tokenService as never,
    );

    await expect(service.refresh('old-refresh-token')).resolves.toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
    });
    expect(tx.refreshToken.update).toHaveBeenCalledWith({
      where: { id: 'refresh_1' },
      data: expect.objectContaining({
        revokedAt: expect.any(Date),
        replacedByTokenId: 'refresh_2',
      }),
    });
  });

  it('rejects a revoked refresh token', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'refresh_1' }]),
      refreshToken: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'refresh_1',
          userId: 'user_1',
          familyId: 'family_1',
          revokedAt: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
          user: { status: 'ACTIVE' },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      {
        hashRefreshToken: jest.fn().mockReturnValue('old-hash'),
      } as never,
    );

    await expect(service.refresh('old-refresh-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'family_1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('revokes the current refresh token on logout', async () => {
    const prisma = {
      refreshToken: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const tokenService = {
      hashRefreshToken: jest.fn().mockReturnValue('refresh-hash'),
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      tokenService as never,
    );

    await service.logout('refresh-token');

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { tokenHash: 'refresh-hash', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('maps unique constraint errors to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['email'] },
      },
    );

    const prisma = {
      $transaction: jest.fn().mockRejectedValue(uniqueError),
    } as unknown as PrismaService;

    const passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
    } as unknown as PasswordService;

    const service = new AuthService(prisma, passwordService, { createAccessToken: jest.fn() } as never);

    await expect(service.register(registerDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
