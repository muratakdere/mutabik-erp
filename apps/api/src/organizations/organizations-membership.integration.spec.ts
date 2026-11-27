import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { MembershipStatus, PrismaClient, RoleKey } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { OrganizationsService } from './organizations.service';

const testDatabaseUrl = process.env.INTEGRATION_TEST_DATABASE_URL;

if (testDatabaseUrl && new URL(testDatabaseUrl).pathname !== '/mutabik_integration_test') {
  throw new Error('Integration tests must use the mutabik_integration_test database.');
}

const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase('OrganizationsService owner changes (PostgreSQL)', () => {
  const prisma = new PrismaClient(
    testDatabaseUrl ? { datasources: { db: { url: testDatabaseUrl } } } : undefined,
  );
  const service = new OrganizationsService(
    prisma as PrismaService,
    new AuditLogsService(prisma as PrismaService),
  );
  const suffix = randomUUID();
  let organizationId: string | undefined;
  let ownerOneId: string | undefined;
  let ownerTwoId: string | undefined;
  let ownerOneMembershipId: string | undefined;
  let ownerTwoMembershipId: string | undefined;

  beforeAll(async () => {
    await prisma.$connect();
    const organization = await prisma.organization.create({
      data: { name: 'Owner lock integration test', slug: `owner-lock-${suffix}` },
    });
    organizationId = organization.id;
    const [ownerOne, ownerTwo] = await Promise.all([
      prisma.user.create({
        data: {
          email: `owner-one-${suffix}@example.invalid`,
          passwordHash: 'unused-in-integration-test',
          firstName: 'Owner',
          lastName: 'One',
        },
      }),
      prisma.user.create({
        data: {
          email: `owner-two-${suffix}@example.invalid`,
          passwordHash: 'unused-in-integration-test',
          firstName: 'Owner',
          lastName: 'Two',
        },
      }),
    ]);
    ownerOneId = ownerOne.id;
    ownerTwoId = ownerTwo.id;
    const [membershipOne, membershipTwo] = await Promise.all([
      prisma.membership.create({
        data: { organizationId: organization.id, userId: ownerOne.id, role: RoleKey.OWNER },
      }),
      prisma.membership.create({
        data: { organizationId: organization.id, userId: ownerTwo.id, role: RoleKey.OWNER },
      }),
    ]);
    ownerOneMembershipId = membershipOne.id;
    ownerTwoMembershipId = membershipTwo.id;
  }, 30_000);

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.organization.delete({ where: { id: organizationId } });
      }
      if (ownerOneId) await prisma.user.delete({ where: { id: ownerOneId } });
      if (ownerTwoId) await prisma.user.delete({ where: { id: ownerTwoId } });
    } finally {
      await prisma.$disconnect();
    }
  }, 30_000);

  it('does not allow two concurrent owners to remove each other as the last owner', async () => {
    const results = await Promise.allSettled([
      service.updateMemberRole(
        organizationId!,
        ownerTwoMembershipId!,
        ownerOneId!,
        RoleKey.OWNER,
        { role: RoleKey.ADMIN },
      ),
      service.updateMemberStatus(
        organizationId!,
        ownerOneMembershipId!,
        ownerTwoId!,
        RoleKey.OWNER,
        { status: MembershipStatus.SUSPENDED },
      ),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toBeInstanceOf(BadRequestException);
    }

    const activeOwners = await prisma.membership.count({
      where: {
        organizationId: organizationId!,
        role: RoleKey.OWNER,
        status: MembershipStatus.ACTIVE,
      },
    });
    expect(activeOwners).toBe(1);

    const auditEvents = await prisma.auditLog.count({
      where: {
        organizationId: organizationId!,
        action: { in: ['MEMBER_ROLE_CHANGED', 'MEMBER_STATUS_CHANGED'] },
      },
    });
    expect(auditEvents).toBe(1);
  }, 30_000);
});
