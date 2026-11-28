import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma, RoleKey } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

const emailServiceMock = {
  sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
};

describe('AuthService', () => {
  const registerDto = {
    email: 'founder@mutabik.test',
    password: 'strong-password',
    firstName: 'Murat',
    lastName: 'Akdere',
    organizationName: 'Mutabık Demo',
  };

  it('stores a pending registration without creating an account before email verification', async () => {
    const tx = { pendingRegistration: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), upsert: jest.fn().mockResolvedValue({}) } };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) }, $transaction: jest.fn(async (callback) => callback(tx)) } as unknown as PrismaService;
    const passwordService = { hash: jest.fn() } as unknown as PasswordService;
    const tokenService = { createEmailVerificationToken: jest.fn().mockReturnValue('raw-verification-token'), hashEmailVerificationToken: jest.fn().mockReturnValue('hashed-verification-token') };
    emailServiceMock.sendVerificationEmail.mockClear();
    const service = new AuthService(prisma, passwordService, tokenService as never, emailServiceMock as never);

    await expect(service.register(registerDto)).resolves.toEqual({ verificationEmailSent: true });
    expect(passwordService.hash).not.toHaveBeenCalled();
    expect(tx.pendingRegistration.upsert).toHaveBeenCalledWith({
      where: { email: registerDto.email },
      create: expect.objectContaining({ email: registerDto.email, firstName: registerDto.firstName, lastName: registerDto.lastName, organizationName: registerDto.organizationName, tokenHash: 'hashed-verification-token', expiresAt: expect.any(Date) }),
      update: expect.objectContaining({ tokenHash: 'hashed-verification-token' }),
    });
    expect(emailServiceMock.sendVerificationEmail).toHaveBeenCalledWith(registerDto.email, registerDto.firstName, 'raw-verification-token');
  });
  it('returns an access token and active memberships after a successful login', async () => {
    const user = {
      id: 'user_1',
      email: registerDto.email,
      passwordHash: 'stored-hash',
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      authVersion: 0,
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
      $transaction: jest.fn(async (callback) => callback(tx)),
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ passwordHash: user.passwordHash, authVersion: 0, status: 'ACTIVE', emailVerifiedAt: user.emailVerifiedAt }]),
      refreshToken: { create: jest.fn().mockResolvedValue({ id: 'token_1' }) },
    };
    const passwordService = { verify: jest.fn().mockResolvedValue(true) };
    const service = new AuthService(
      prisma as never,
      passwordService as never,
      tokenService as never,
      emailServiceMock as never,
    );

    const result = await service.login({
      email: registerDto.email,
      password: registerDto.password,
    });

    expect(tokenService.createAccessToken).toHaveBeenCalledWith('user_1', 0);
    expect(tokenService.createRefreshToken).toHaveBeenCalledTimes(1);
    expect(tokenService.hashRefreshToken).toHaveBeenCalledWith('refresh-token');
    expect(tx.refreshToken.create).toHaveBeenCalledWith(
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

  it('rejects a sign-in that raced with a password reset', async () => {
    const user = { id: 'user_1', email: registerDto.email, passwordHash: 'old-hash', authVersion: 0, status: 'ACTIVE', emailVerifiedAt: new Date(), memberships: [] };
    const tx = { $queryRaw: jest.fn().mockResolvedValue([{ passwordHash: 'new-hash', authVersion: 1, status: 'ACTIVE', emailVerifiedAt: user.emailVerifiedAt }]), refreshToken: { create: jest.fn() } };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(user) }, $transaction: jest.fn(async (callback) => callback(tx)) };
    const service = new AuthService(prisma as never, { verify: jest.fn().mockResolvedValue(true) } as never, { createRefreshToken: jest.fn().mockReturnValue('token'), hashRefreshToken: jest.fn().mockReturnValue('hash'), createAccessToken: jest.fn() } as never, emailServiceMock as never);

    await expect(service.login({ email: registerDto.email, password: 'old-password' })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });

  it('consumes a reset link and revokes refresh tokens atomically', async () => {
    const tx = {
      passwordResetToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
    };
    const prisma = {
      passwordResetToken: { findUnique: jest.fn().mockResolvedValue({ id: 'reset_1', userId: 'user_1' }) },
      $transaction: jest.fn(async (callback) => callback(tx)),
    };
    const service = new AuthService(
      prisma as never,
      { hash: jest.fn().mockResolvedValue('new-hash') } as never,
      { hashPasswordResetToken: jest.fn().mockReturnValue('token-hash') } as never,
      emailServiceMock as never,
    );

    await expect(service.completePasswordReset({ token: 'raw-token', password: 'new-password' })).resolves.toEqual({ message: 'Password updated. Sign in again.', userId: 'user_1' });
    expect(tx.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { id: 'reset_1', tokenHash: 'token-hash', expiresAt: { gt: expect.any(Date) } } });
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { id: 'user_1', status: 'ACTIVE', emailVerifiedAt: { not: null } }, data: { passwordHash: 'new-hash', authVersion: { increment: 1 } } });
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'user_1', revokedAt: null }, data: { revokedAt: expect.any(Date) } });
  });

  it('rejects a consumed reset link before changing the password', async () => {
    const tx = {
      passwordResetToken: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      user: { updateMany: jest.fn() },
      refreshToken: { updateMany: jest.fn() },
    };
    const prisma = {
      passwordResetToken: { findUnique: jest.fn().mockResolvedValue({ id: 'reset_1', userId: 'user_1' }) },
      $transaction: jest.fn(async (callback) => callback(tx)),
    };
    const service = new AuthService(
      prisma as never,
      { hash: jest.fn().mockResolvedValue('new-hash') } as never,
      { hashPasswordResetToken: jest.fn().mockReturnValue('token-hash') } as never,
      emailServiceMock as never,
    );

    await expect(service.completePasswordReset({ token: 'raw-token', password: 'new-password' })).rejects.toThrow('Invalid or expired password reset link.');
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('changes a verified user password and revokes all old credentials in one transaction', async () => {
    const currentUser = { passwordHash: 'old-hash', status: 'ACTIVE', emailVerifiedAt: new Date() };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([currentUser]),
      user: { update: jest.fn().mockResolvedValue({}) },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
      passwordResetToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(currentUser) }, $transaction: jest.fn(async (callback) => callback(tx)) };
    const passwordService = { verify: jest.fn().mockResolvedValue(true), hash: jest.fn().mockResolvedValue('new-hash') };
    const service = new AuthService(prisma as never, passwordService as never, {} as never, emailServiceMock as never);

    await expect(service.changePassword('user_1', { currentPassword: 'old-password', newPassword: 'new-password' })).resolves.toEqual({ message: 'Password changed. Sign in again.' });
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: 'user_1' }, data: { passwordHash: 'new-hash', authVersion: { increment: 1 } } });
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'user_1', revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(tx.passwordResetToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user_1' } });
  });

  it('does not update credentials when the current password is wrong or changed concurrently', async () => {
    const currentUser = { passwordHash: 'old-hash', status: 'ACTIVE', emailVerifiedAt: new Date() };
    const tx = { $queryRaw: jest.fn().mockResolvedValue([{ ...currentUser, passwordHash: 'other-hash' }]), user: { update: jest.fn() }, refreshToken: { updateMany: jest.fn() }, passwordResetToken: { deleteMany: jest.fn() } };
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(currentUser) }, $transaction: jest.fn(async (callback) => callback(tx)) };
    const passwordService = { verify: jest.fn().mockResolvedValue(false), hash: jest.fn().mockResolvedValue('new-hash') };
    const service = new AuthService(prisma as never, passwordService as never, {} as never, emailServiceMock as never);
    const dto = { currentPassword: 'old-password', newPassword: 'new-password' };

    await expect(service.changePassword('user_1', dto)).rejects.toThrow('Current password is incorrect.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    passwordService.verify.mockResolvedValueOnce(true);
    await expect(service.changePassword('user_1', dto)).rejects.toThrow('Account changed. Sign in and try again.');
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('blocks login for a user whose email is not verified', async () => {
    const user = {
      id: 'user_1',
      email: registerDto.email,
      passwordHash: 'stored-hash',
      firstName: registerDto.firstName,
      lastName: registerDto.lastName,
      status: 'ACTIVE',
      emailVerifiedAt: null,
      memberships: [],
    };
    const tokenService = {
      createAccessToken: jest.fn(),
      createRefreshToken: jest.fn(),
      hashRefreshToken: jest.fn(),
    };
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(user) },
      refreshToken: { create: jest.fn() },
    };
    const passwordService = { verify: jest.fn().mockResolvedValue(true) };
    const service = new AuthService(
      prisma as never,
      passwordService as never,
      tokenService as never,
      emailServiceMock as never,
    );

    await expect(service.login({
      email: registerDto.email,
      password: registerDto.password,
    })).rejects.toThrow('Verify your email before signing in.');
    expect(tokenService.createAccessToken).not.toHaveBeenCalled();
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('returns pending account details for a valid email token', async () => {
    const registration = { email: registerDto.email, firstName: registerDto.firstName, lastName: registerDto.lastName, organizationName: registerDto.organizationName };
    const prisma = { pendingRegistration: { findFirst: jest.fn().mockResolvedValue(registration) } };
    const tokenService = { hashEmailVerificationToken: jest.fn().mockReturnValue('hashed-token') };
    const service = new AuthService(prisma as never, {} as never, tokenService as never, emailServiceMock as never);
    await expect(service.getRegistrationDetails('raw-token')).resolves.toEqual(registration);
    expect(prisma.pendingRegistration.findFirst).toHaveBeenCalledWith({ where: { tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) } }, select: { email: true, firstName: true, lastName: true, organizationName: true } });
  });

  it('creates a verified user, organization, and OWNER membership in one transaction after email proof', async () => {
    const tx = {
      pendingRegistration: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      user: { create: jest.fn().mockResolvedValue({ id: 'user_1' }) },
      organization: { create: jest.fn().mockResolvedValue({ id: 'org_1' }) },
      membership: { create: jest.fn().mockResolvedValue({ id: 'membership_1' }) },
    };
    const prisma = { pendingRegistration: { findFirst: jest.fn().mockResolvedValue({ id: 'pending_1', email: registerDto.email }) }, $transaction: jest.fn(async (callback) => callback(tx)) };
    const passwordService = { hash: jest.fn().mockResolvedValue('hashed-password') };
    const tokenService = { hashEmailVerificationToken: jest.fn().mockReturnValue('hashed-token') };
    const service = new AuthService(prisma as never, passwordService as never, tokenService as never, emailServiceMock as never);
    const dto = { token: 'raw-token', password: registerDto.password, firstName: registerDto.firstName, lastName: registerDto.lastName, organizationName: registerDto.organizationName };
    await expect(service.verifyEmail(dto)).resolves.toEqual({ message: 'E-posta doğrulandı. Şimdi giriş yapabilirsin.' });
    expect(passwordService.hash).toHaveBeenCalledWith(dto.password);
    expect(tx.pendingRegistration.deleteMany).toHaveBeenCalledWith({ where: { id: 'pending_1', tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) } } });
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ email: registerDto.email, passwordHash: 'hashed-password', firstName: dto.firstName, lastName: dto.lastName, emailVerifiedAt: expect.any(Date) }) });
    expect(tx.organization.create).toHaveBeenCalledWith({ data: expect.objectContaining({ name: dto.organizationName, slug: expect.stringMatching(/^mutabik-demo-[a-f0-9]{16}$/) }) });
    expect(tx.membership.create).toHaveBeenCalledWith({ data: { organizationId: 'org_1', userId: 'user_1', role: RoleKey.OWNER } });
  });

  it('rejects expired, invalid, or already-claimed registration tokens', async () => {
    const dto = { token: 'expired-token', password: registerDto.password, firstName: registerDto.firstName, lastName: registerDto.lastName, organizationName: registerDto.organizationName };
    const expiredService = new AuthService({ pendingRegistration: { findFirst: jest.fn().mockResolvedValue(null) } } as never, {} as never, { hashEmailVerificationToken: jest.fn().mockReturnValue('expired-hash') } as never, emailServiceMock as never);
    await expect(expiredService.verifyEmail(dto)).rejects.toThrow('invalid or expired');
    const tx = { pendingRegistration: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) }, user: { create: jest.fn() }, organization: { create: jest.fn() }, membership: { create: jest.fn() } };
    const racingService = new AuthService({ pendingRegistration: { findFirst: jest.fn().mockResolvedValue({ id: 'pending_1', email: registerDto.email }) }, $transaction: jest.fn(async (callback) => callback(tx)) } as never, { hash: jest.fn().mockResolvedValue('hash') } as never, { hashEmailVerificationToken: jest.fn().mockReturnValue('hashed-token') } as never, emailServiceMock as never);
    await expect(racingService.verifyEmail({ ...dto, token: 'raw-token' })).rejects.toThrow('invalid or expired');
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('resends a rotated token for a pending registration', async () => {
    const prisma = { pendingRegistration: { findUnique: jest.fn().mockResolvedValue({ id: 'pending_1', email: registerDto.email, firstName: registerDto.firstName }), update: jest.fn().mockResolvedValue({}) } };
    const tokenService = { createEmailVerificationToken: jest.fn().mockReturnValue('new-raw-token'), hashEmailVerificationToken: jest.fn().mockReturnValue('new-token-hash') };
    emailServiceMock.sendVerificationEmail.mockClear();
    const service = new AuthService(prisma as never, {} as never, tokenService as never, emailServiceMock as never);
    await service.resendVerificationEmail(registerDto.email);
    expect(prisma.pendingRegistration.update).toHaveBeenCalledWith({ where: { id: 'pending_1' }, data: { tokenHash: 'new-token-hash', expiresAt: expect.any(Date) } });
    expect(emailServiceMock.sendVerificationEmail).toHaveBeenCalledWith(registerDto.email, registerDto.firstName, 'new-raw-token');
  });

  it('returns the same resend response when no pending email exists', async () => {
    emailServiceMock.sendVerificationEmail.mockClear();
    const prisma = { pendingRegistration: { findUnique: jest.fn().mockResolvedValue(null) } };
    const service = new AuthService(prisma as never, {} as never, {} as never, emailServiceMock as never);
    await expect(service.resendVerificationEmail('unknown@example.test')).resolves.toEqual({ message: 'E-posta uygunsa yeni bir doğrulama bağlantısı gönderilecektir.' });
    expect(emailServiceMock.sendVerificationEmail).not.toHaveBeenCalled();
  });

  it('stores only a password reset token hash and sends a link for an active verified user', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({
        id: 'user_1', email: registerDto.email, firstName: 'Murat',
        status: 'ACTIVE', emailVerifiedAt: new Date(),
      }) },
      passwordResetToken: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const tokenService = {
      createPasswordResetToken: jest.fn().mockReturnValue('raw-reset-token'),
      hashPasswordResetToken: jest.fn().mockReturnValue('hashed-reset-token'),
    };
    emailServiceMock.sendPasswordResetEmail.mockClear();
    const service = new AuthService(prisma as never, {} as never, tokenService as never, emailServiceMock as never);

    await expect(service.requestPasswordReset(registerDto.email)).resolves.toEqual({
      message: 'E-posta adresi uygunsa şifre sıfırlama bağlantısı gönderilecektir.',
    });
    expect(prisma.passwordResetToken.upsert).toHaveBeenCalledWith({
      where: { userId: 'user_1' },
      create: { userId: 'user_1', tokenHash: 'hashed-reset-token', expiresAt: expect.any(Date) },
      update: { tokenHash: 'hashed-reset-token', expiresAt: expect.any(Date) },
    });
    expect(emailServiceMock.sendPasswordResetEmail).toHaveBeenCalledWith(registerDto.email, 'Murat', 'raw-reset-token');
  });

  it('returns the same response without sending mail for an unknown account', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) }, passwordResetToken: { upsert: jest.fn() } };
    emailServiceMock.sendPasswordResetEmail.mockClear();
    const service = new AuthService(prisma as never, {} as never, {} as never, emailServiceMock as never);

    await expect(service.requestPasswordReset('unknown@example.test')).resolves.toEqual({
      message: 'E-posta adresi uygunsa şifre sıfırlama bağlantısı gönderilecektir.',
    });
    expect(prisma.passwordResetToken.upsert).not.toHaveBeenCalled();
    expect(emailServiceMock.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
  it('rejects invalid credentials with a generic unauthorized error', async () => {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new AuthService(
      prisma as never,
      {} as never,
      { createAccessToken: jest.fn() } as never,
      emailServiceMock as never,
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
          user: { status: 'ACTIVE', authVersion: 0 },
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
      emailServiceMock as never,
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
      emailServiceMock as never,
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
      emailServiceMock as never,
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
      user: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn().mockRejectedValue(uniqueError),
    } as unknown as PrismaService;

    const passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
    } as unknown as PasswordService;

    const service = new AuthService(
      prisma,
      passwordService,
      {
        createAccessToken: jest.fn(),
        createEmailVerificationToken: jest.fn().mockReturnValue('raw-token'),
        hashEmailVerificationToken: jest.fn().mockReturnValue('hashed-token'),
      } as never,
      emailServiceMock as never,
    );

    await expect(service.register(registerDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
