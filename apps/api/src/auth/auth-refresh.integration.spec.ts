import { randomUUID } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

const testDatabaseUrl = process.env.INTEGRATION_TEST_DATABASE_URL;

if (testDatabaseUrl && new URL(testDatabaseUrl).pathname !== '/mutabik_integration_test') {
  throw new Error('Integration tests must use the mutabik_integration_test database.');
}

const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase('AuthService refresh token reuse (PostgreSQL)', () => {
  const prisma = new PrismaClient(
    testDatabaseUrl ? { datasources: { db: { url: testDatabaseUrl } } } : undefined,
  );
  const tokenService = new TokenService({
    get: () => 'integration-test-jwt-secret',
  } as unknown as ConfigService);
  const service = new AuthService(
    prisma as PrismaService,
    {} as PasswordService,
    tokenService,
    {} as EmailService,
  );
  const suffix = randomUUID();
  let userId: string | undefined;

  beforeAll(async () => {
    await prisma.$connect();
    const user = await prisma.user.create({
      data: {
        email: `refresh-reuse-${suffix}@example.invalid`,
        passwordHash: 'unused-in-integration-test',
        firstName: 'Refresh',
        lastName: 'Test',
      },
    });
    userId = user.id;
  }, 30_000);

  afterAll(async () => {
    try {
      if (userId) await prisma.user.delete({ where: { id: userId } });
    } finally {
      await prisma.$disconnect();
    }
  }, 30_000);

  it('commits family revocation before rejecting a reused token', async () => {
    const familyId = randomUUID();
    const oldToken = randomUUID();
    const currentToken = randomUUID();
    const unrelatedToken = randomUUID();
    const expiresAt = new Date(Date.now() + 60_000);

    await prisma.refreshToken.createMany({
      data: [
        {
          userId: userId!,
          familyId,
          tokenHash: tokenService.hashRefreshToken(oldToken),
          expiresAt,
          revokedAt: new Date(),
        },
        {
          userId: userId!,
          familyId,
          tokenHash: tokenService.hashRefreshToken(currentToken),
          expiresAt,
        },
        {
          userId: userId!,
          familyId: randomUUID(),
          tokenHash: tokenService.hashRefreshToken(unrelatedToken),
          expiresAt,
        },
      ],
    });

    await expect(service.refresh(oldToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    const current = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenService.hashRefreshToken(currentToken) },
    });
    const unrelated = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenService.hashRefreshToken(unrelatedToken) },
    });
    expect(current.revokedAt).not.toBeNull();
    expect(unrelated.revokedAt).toBeNull();
  }, 30_000);
});
