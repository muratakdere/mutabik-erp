import { randomUUID } from 'node:crypto';
import { ForbiddenException, INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaClient, RoleKey } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EmailService } from '../auth/email.service';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { PrismaService } from '../common/database/prisma.service';
import { OrganizationContextGuard } from './organization-context.guard';
import { OrganizationInvitationsService } from './organization-invitations.service';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';

const testDatabaseUrl = process.env.INTEGRATION_TEST_DATABASE_URL;
if (testDatabaseUrl && new URL(testDatabaseUrl).pathname !== '/mutabik_integration_test') {
  throw new Error('Integration tests must use the mutabik_integration_test database.');
}
const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase('OrganizationInvitationsService isolation and roles (PostgreSQL)', () => {
  const prisma = new PrismaClient(
    testDatabaseUrl ? { datasources: { db: { url: testDatabaseUrl } } } : undefined,
  );
  const tokens = {
    createInvitationToken: jest.fn().mockReturnValue('new-integration-token'),
    hashInvitationToken: jest.fn((value: string) => `hash-${value}`),
  } as unknown as TokenService;
  const emails = { sendInvitationEmail: jest.fn().mockResolvedValue(undefined) } as unknown as EmailService;
  const service = new OrganizationInvitationsService(
    prisma as PrismaService, tokens, emails,
    new AuditLogsService(prisma as PrismaService), {} as PasswordService,
  );
  const accessTokens = new TokenService({
    get: (key: string) => key === 'JWT_SECRET' ? 'invitation-http-integration-secret' : undefined,
  } as ConfigService);
  const suffix = randomUUID();
  const organizationIds: string[] = [];
  const userIds: string[] = [];
  let organizationA: string;
  let organizationB: string;
  let ownerA: string;
  let adminA: string;
  let viewerA: string;
  let foreignInvitationId: string;
  let ownerInvitationId: string;
  let adminInvitationId: string;
  let ordinaryInvitationId: string;
  let app: INestApplication | undefined;
  let apiUrl: string;

  async function request(method: string, path: string, userId?: string, organizationId?: string) {
    return fetch(`${apiUrl}/api/organizations/invitations${path}`, {
      method,
      headers: {
        ...(userId ? { Authorization: `Bearer ${accessTokens.createAccessToken(userId, 0)}` } : {}),
        ...(organizationId ? { 'X-Organization-Id': organizationId } : {}),
      },
    });
  }

  beforeAll(async () => {
    await prisma.$connect();
    const [a, b] = await Promise.all([
      prisma.organization.create({ data: { name: 'Invite isolation A', slug: `invite-a-${suffix}` } }),
      prisma.organization.create({ data: { name: 'Invite isolation B', slug: `invite-b-${suffix}` } }),
    ]);
    organizationA = a.id;
    organizationB = b.id;
    organizationIds.push(a.id, b.id);

    const [owner, admin, viewer] = await Promise.all([
      prisma.user.create({ data: { email: `invite-owner-${suffix}@example.invalid`,
        firstName: 'Owner', lastName: 'A', passwordHash: 'unused-in-integration-test',
        emailVerifiedAt: new Date() } }),
      prisma.user.create({ data: { email: `invite-admin-${suffix}@example.invalid`,
        firstName: 'Admin', lastName: 'A', passwordHash: 'unused-in-integration-test',
        emailVerifiedAt: new Date() } }),
      prisma.user.create({ data: { email: `invite-viewer-${suffix}@example.invalid`,
        firstName: 'Viewer', lastName: 'A', passwordHash: 'unused-in-integration-test',
        emailVerifiedAt: new Date() } }),
    ]);
    ownerA = owner.id;
    adminA = admin.id;
    viewerA = viewer.id;
    userIds.push(owner.id, admin.id, viewer.id);
    await prisma.membership.createMany({ data: [
      { organizationId: organizationA, userId: ownerA, role: RoleKey.OWNER },
      { organizationId: organizationA, userId: adminA, role: RoleKey.ADMIN },
      { organizationId: organizationA, userId: viewerA, role: RoleKey.VIEWER },
    ] });

    const [foreign, ownerInvite, adminInvite, ordinary] = await Promise.all([
      prisma.organizationInvitation.create({ data: { organizationId: organizationB,
        email: `foreign-${suffix}@example.invalid`, role: RoleKey.VIEWER,
        tokenHash: `foreign-${suffix}`, expiresAt: new Date(Date.now() + 86_400_000) } }),
      prisma.organizationInvitation.create({ data: { organizationId: organizationA,
        email: `owner-invite-${suffix}@example.invalid`, role: RoleKey.OWNER,
        tokenHash: `owner-${suffix}`, expiresAt: new Date(Date.now() + 86_400_000) } }),
      prisma.organizationInvitation.create({ data: { organizationId: organizationA,
        email: `admin-invite-${suffix}@example.invalid`, role: RoleKey.ADMIN,
        tokenHash: `admin-${suffix}`, expiresAt: new Date(Date.now() + 86_400_000) } }),
      prisma.organizationInvitation.create({ data: { organizationId: organizationA,
        email: `ordinary-${suffix}@example.invalid`, role: RoleKey.VIEWER,
        tokenHash: `ordinary-${suffix}`, expiresAt: new Date(Date.now() + 86_400_000) } }),
    ]);
    foreignInvitationId = foreign.id;
    ownerInvitationId = ownerInvite.id;
    adminInvitationId = adminInvite.id;
    ordinaryInvitationId = ordinary.id;

    const moduleRef = await Test.createTestingModule({
      controllers: [OrganizationsController],
      providers: [
        Reflector,
        { provide: PrismaService, useValue: prisma },
        { provide: TokenService, useValue: accessTokens },
        { provide: OrganizationsService, useValue: {} },
        { provide: OrganizationInvitationsService, useValue: service },
        JwtAuthGuard, OrganizationContextGuard, PermissionsGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ forbidNonWhitelisted: true, transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
    apiUrl = await app.getUrl();
  }, 30_000);

  afterAll(async () => {
    try {
      await app?.close();
      if (organizationIds.length) {
        await prisma.auditLog.deleteMany({ where: { organizationId: { in: organizationIds } } });
        await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
      }
      if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  }, 30_000);

  it('lists only invitations belonging to the selected company', async () => {
    const result = await service.listInvitations(organizationA, { page: 1, limit: 20 });
    expect(result.meta.total).toBe(3);
    expect(result.data.map((invitation) => invitation.id)).toEqual(
      expect.arrayContaining([ownerInvitationId, adminInvitationId, ordinaryInvitationId]),
    );
    expect(result.data.map((invitation) => invitation.id)).not.toContain(foreignInvitationId);
  });

  it('enforces JWT, company membership and users.manage on the real GET endpoint', async () => {
    expect((await request('GET', '', undefined, organizationA)).status).toBe(401);
    expect((await request('GET', '', viewerA, organizationA)).status).toBe(403);
    expect((await request('GET', '', ownerA, organizationB)).status).toBe(403);
    const response = await request('GET', '', ownerA, organizationA);
    expect(response.status).toBe(200);
    const body = await response.json() as { data: Array<{ id: string }> };
    expect(body.data.map((invitation) => invitation.id)).not.toContain(foreignInvitationId);
  });

  it('returns 403 when ADMIN tries privileged invitation actions over HTTP', async () => {
    expect((await request('POST', `/${ownerInvitationId}/resend`, adminA, organizationA)).status).toBe(403);
    expect((await request('DELETE', `/${adminInvitationId}`, adminA, organizationA)).status).toBe(403);
    expect(await prisma.organizationInvitation.findUnique({ where: { id: ownerInvitationId } })).not.toBeNull();
    expect(await prisma.organizationInvitation.findUnique({ where: { id: adminInvitationId } })).not.toBeNull();
  });

  it('does not expose another company invitation through HTTP action URLs', async () => {
    expect((await request('POST', `/${foreignInvitationId}/resend`, ownerA, organizationA)).status).toBe(404);
    expect((await request('DELETE', `/${foreignInvitationId}`, ownerA, organizationA)).status).toBe(404);
    expect(await prisma.organizationInvitation.findUnique({ where: { id: foreignInvitationId } })).not.toBeNull();
  });

  it('cannot resend or revoke another company invitation, even using its known ID', async () => {
    const before = await prisma.organizationInvitation.findUniqueOrThrow({ where: { id: foreignInvitationId } });
    await expect(service.resendInvitation(organizationA, foreignInvitationId, ownerA))
      .rejects.toBeInstanceOf(NotFoundException);
    await expect(service.revokeInvitation(organizationA, foreignInvitationId, ownerA))
      .rejects.toBeInstanceOf(NotFoundException);
    const after = await prisma.organizationInvitation.findUniqueOrThrow({ where: { id: foreignInvitationId } });
    expect(after.tokenHash).toBe(before.tokenHash);
    expect(after.expiresAt).toEqual(before.expiresAt);
    expect(emails.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('rejects an actor who has no membership in the targeted company', async () => {
    await expect(service.resendInvitation(organizationB, foreignInvitationId, ownerA))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.revokeInvitation(organizationB, foreignInvitationId, ownerA))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.organizationInvitation.findUnique({ where: { id: foreignInvitationId } })).not.toBeNull();
    expect(emails.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('prevents ADMIN from managing OWNER and ADMIN invitations', async () => {
    await expect(service.resendInvitation(organizationA, ownerInvitationId, adminA))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.revokeInvitation(organizationA, adminInvitationId, adminA))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.createInvitation(organizationA, adminA, {
      email: `new-admin-${suffix}@example.invalid`, role: RoleKey.ADMIN,
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.organizationInvitation.findUnique({ where: { id: ownerInvitationId } })).not.toBeNull();
    expect(await prisma.organizationInvitation.findUnique({ where: { id: adminInvitationId } })).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { organizationId: organizationA } })).toBe(0);
    expect(emails.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('allows ADMIN to manage an ordinary invitation and audits the changes', async () => {
    await service.resendInvitation(organizationA, ordinaryInvitationId, adminA);
    const updated = await prisma.organizationInvitation.findUniqueOrThrow({ where: { id: ordinaryInvitationId } });
    expect(updated.tokenHash).toBe('hash-new-integration-token');
    expect(updated.invitedByUserId).toBe(adminA);
    expect(emails.sendInvitationEmail).toHaveBeenCalledTimes(1);
    await service.revokeInvitation(organizationA, ordinaryInvitationId, adminA);
    expect(await prisma.organizationInvitation.findUnique({ where: { id: ordinaryInvitationId } })).toBeNull();
    const events = await prisma.auditLog.findMany({
      where: { organizationId: organizationA, entityId: ordinaryInvitationId },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((event) => event.action).sort()).toEqual(['INVITATION_RESENT', 'INVITATION_REVOKED']);
  });
});
