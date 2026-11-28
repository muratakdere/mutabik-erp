import { MembershipStatus, RoleKey } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  it('lists only members from the requested organization', async () => {
    const prisma = {
      membership: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'membership_1',
            role: RoleKey.ADMIN,
            status: MembershipStatus.ACTIVE,
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            user: {
              id: 'user_1',
              email: 'admin@mutabik.test',
              firstName: 'Murat',
              lastName: 'Akdere',
            },
          },
        ]),
      },
    } as unknown as PrismaService;
    const service = new OrganizationsService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(service.listMembers('org_1')).resolves.toEqual([
      {
        membershipId: 'membership_1',
        userId: 'user_1',
        email: 'admin@mutabik.test',
        firstName: 'Murat',
        lastName: 'Akdere',
        role: RoleKey.ADMIN,
        status: MembershipStatus.ACTIVE,
        joinedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    expect(prisma.membership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org_1' } }),
    );
  });

  it('updates another member role within the same organization', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'org_1' }]),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership_2',
          organizationId: 'org_1',
          userId: 'user_2',
          role: RoleKey.VIEWER,
          status: MembershipStatus.ACTIVE,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          user: {
            id: 'user_2',
            email: 'viewer@mutabik.test',
            firstName: 'Test',
            lastName: 'User',
          },
        }),
        update: jest.fn().mockResolvedValue({
          id: 'membership_2',
          role: RoleKey.SALES_MANAGER,
          status: MembershipStatus.ACTIVE,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          user: {
            id: 'user_2',
            email: 'viewer@mutabik.test',
            firstName: 'Test',
            lastName: 'User',
          },
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new OrganizationsService(prisma, auditLogsService);

    await expect(
      service.updateMemberRole(
        'org_1',
        'membership_2',
        'owner_1',
        RoleKey.OWNER,
        { role: RoleKey.SALES_MANAGER },
      ),
    ).resolves.toMatchObject({
      membershipId: 'membership_2',
      role: RoleKey.SALES_MANAGER,
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'owner_1',
        action: 'MEMBER_ROLE_CHANGED',
        entity: 'Membership',
        entityId: 'membership_2',
        before: { role: RoleKey.VIEWER },
        after: { role: RoleKey.SALES_MANAGER },
        metadata: {
          targetUserId: 'user_2',
          targetEmail: 'viewer@mutabik.test',
        },
      },
      tx,
    );
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('prevents removing the last active owner', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'org_1' }]),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership_owner',
          userId: 'owner_2',
          role: RoleKey.OWNER,
          status: MembershipStatus.ACTIVE,
          user: {
            id: 'owner_2',
            email: 'owner@mutabik.test',
            firstName: 'Owner',
            lastName: 'User',
          },
        }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;
    const service = new OrganizationsService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.updateMemberRole(
        'org_1',
        'membership_owner',
        'owner_1',
        RoleKey.OWNER,
        { role: RoleKey.ADMIN },
      ),
    ).rejects.toThrow('at least one active owner');
  });

  it('prevents an admin from assigning the admin role', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'org_1' }]),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership_2',
          userId: 'user_2',
          role: RoleKey.VIEWER,
          status: MembershipStatus.ACTIVE,
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;
    const service = new OrganizationsService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.updateMemberRole(
        'org_1',
        'membership_2',
        'admin_1',
        RoleKey.ADMIN,
        { role: RoleKey.ADMIN },
      ),
    ).rejects.toThrow('Only an owner can assign the admin role.');
    expect(tx.membership.update).not.toHaveBeenCalled();
  });

  it('prevents an admin from changing or suspending another admin', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'org_1' }]),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership_2',
          userId: 'user_2',
          role: RoleKey.ADMIN,
          status: MembershipStatus.ACTIVE,
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;
    const service = new OrganizationsService(
      prisma,
      { create: jest.fn() } as unknown as AuditLogsService,
    );

    await expect(
      service.updateMemberRole(
        'org_1', 'membership_2', 'admin_1', RoleKey.ADMIN,
        { role: RoleKey.VIEWER },
      ),
    ).rejects.toThrow('Only an owner can change an admin role.');
    await expect(
      service.updateMemberStatus(
        'org_1', 'membership_2', 'admin_1', RoleKey.ADMIN,
        { status: MembershipStatus.SUSPENDED },
      ),
    ).rejects.toThrow('Only an owner can change an admin status.');
    expect(tx.membership.update).not.toHaveBeenCalled();
  });

  it('suspends another member', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'org_1' }]),
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'membership_2',
          userId: 'user_2',
          role: RoleKey.VIEWER,
          status: MembershipStatus.ACTIVE,
          user: {
            id: 'user_2',
            email: 'viewer@mutabik.test',
            firstName: 'Test',
            lastName: 'User',
          },
        }),
        update: jest.fn().mockResolvedValue({
          id: 'membership_2',
          role: RoleKey.VIEWER,
          status: MembershipStatus.SUSPENDED,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          user: {
            id: 'user_2',
            email: 'viewer@mutabik.test',
            firstName: 'Test',
            lastName: 'User',
          },
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;
    const auditLogsService = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as AuditLogsService;
    const service = new OrganizationsService(prisma, auditLogsService);

    await expect(
      service.updateMemberStatus(
        'org_1',
        'membership_2',
        'owner_1',
        RoleKey.OWNER,
        { status: MembershipStatus.SUSPENDED },
      ),
    ).resolves.toMatchObject({
      membershipId: 'membership_2',
      status: MembershipStatus.SUSPENDED,
    });
    expect(auditLogsService.create).toHaveBeenCalledWith(
      {
        organizationId: 'org_1',
        userId: 'owner_1',
        action: 'MEMBER_STATUS_CHANGED',
        entity: 'Membership',
        entityId: 'membership_2',
        before: { status: MembershipStatus.ACTIVE },
        after: { status: MembershipStatus.SUSPENDED },
        metadata: {
          targetUserId: 'user_2',
          targetEmail: 'viewer@mutabik.test',
        },
      },
      tx,
    );
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
