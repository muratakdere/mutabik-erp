import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient, RoleKey } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EmailService } from '../auth/email.service';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { PrismaService } from '../common/database/prisma.service';
import { OrganizationInvitationsService } from './organization-invitations.service';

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
  const suffix = randomUUID();
  const organizationIds: string[] = [];
  const userIds: string[] = [];
  let organizationA: string;
  let organizationB: string;
  let ownerA: string;
  let adminA: string;
  let foreignInvitationId: string;
  let ownerInvitationId: string;
  let adminInvitationId: string;
  let ordinaryInvitationId: string;

  beforeAll(async () => {
    await prisma.$connect();
    const [a, b] = await Promise.all([
      prisma.organization.create({ data: { name: 'Invite isolation A', slug: `invite-a-${suffix}` } }),
      prisma.organization.create({ data: { name: 'Invite isolation B', slug: `invite-b-${suffix}` } }),
    ]);
    organizationA = a.id;
    organizationB = b.id;
    organizationIds.push(a.id, b.id);

    const [owner, admin] = await Promise.all([
      prisma.user.create({ data: { email: `invite-owner-${suffix}@example.invalid`,
        firstName: 'Owner', lastName: 'A', passwordHash: 'unused-in-integration-test' } }),
      prisma.user.create({ data: { email: `invite-admin-${suffix}@example.invalid`,
        firstName: 'Admin', lastName: 'A', passwordHash: 'unused-in-integration-test' } }),
    ]);
    ownerA = owner.id;
    adminA = admin.id;
    userIds.push(owner.id, admin.id);
    await prisma.membership.createMany({ data: [
      { organizationId: organizationA, userId: ownerA, role: RoleKey.OWNER },
      { organizationId: organizationA, userId: adminA, role: RoleKey.ADMIN },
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
  }, 30_000);

  afterAll(async () => {
    try {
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
