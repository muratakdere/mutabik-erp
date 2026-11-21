import { MembershipStatus, RoleKey } from '@prisma/client';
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
    const service = new OrganizationsService(prisma);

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
});
