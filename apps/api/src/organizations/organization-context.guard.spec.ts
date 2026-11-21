import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { RoleKey } from '@prisma/client';
import { OrganizationContextGuard } from './organization-context.guard';
import { PrismaService } from '../common/database/prisma.service';

function createContext(request: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('OrganizationContextGuard', () => {
  it('attaches an organization when the user has an active membership', async () => {
    const prisma = {
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          organization: {
            id: 'org_1',
            name: 'Mutabik Demo',
            slug: 'mutabik-demo',
          },
          role: RoleKey.PURCHASE_MANAGER,
        }),
      },
    } as unknown as PrismaService;
    const guard = new OrganizationContextGuard(prisma);
    const request = {
      user: { id: 'user_1' },
      headers: { 'x-organization-id': 'org_1' },
    } as Record<string, unknown>;

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(request.organization).toEqual({
      id: 'org_1',
      name: 'Mutabik Demo',
      slug: 'mutabik-demo',
      role: RoleKey.PURCHASE_MANAGER,
    });
    expect(prisma.membership.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user_1',
          organizationId: 'org_1',
        }),
      }),
    );
  });

  it('rejects access when the user has no membership', async () => {
    const prisma = {
      membership: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;
    const guard = new OrganizationContextGuard(prisma);
    const request = {
      user: { id: 'user_1' },
      headers: { 'x-organization-id': 'org_2' },
    };

    await expect(guard.canActivate(createContext(request))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
