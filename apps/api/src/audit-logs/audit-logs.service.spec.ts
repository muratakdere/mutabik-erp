import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { AuditLogsService } from './audit-logs.service';

describe('AuditLogsService', () => {
  it('lists only the requested tenant audit logs with filters and pagination', async () => {
    const prisma = {
      auditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'audit_1',
            organizationId: 'org_1',
            userId: 'user_1',
            action: 'INVENTORY_ADJUSTED',
            entity: 'InventoryBalance',
            entityId: 'balance_1',
            before: { onHand: '100' },
            after: { onHand: '90' },
            metadata: { reason: 'Damaged' },
            createdAt: new Date('2026-11-22T10:00:00.000Z'),
            user: {
              id: 'user_1',
              email: 'admin@mutabik.test',
              firstName: 'Murat',
              lastName: 'Akdere',
            },
          },
        ]),
        count: jest.fn().mockResolvedValue(21),
      },
    } as unknown as PrismaService;
    const service = new AuditLogsService(prisma);
    const query = Object.assign(new ListAuditLogsQueryDto(), {
      page: 2,
      limit: 10,
      action: 'INVENTORY_ADJUSTED',
      entity: 'InventoryBalance',
      userId: 'user_1',
    });

    const result = await service.list('org_1', query);

    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org_1',
        action: 'INVENTORY_ADJUSTED',
        entity: 'InventoryBalance',
        userId: 'user_1',
      },
      include: {
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: 10,
      take: 10,
    });
    expect(result.data[0].before).toEqual({ onHand: '100' });
    expect(result.meta.totalPages).toBe(3);
  });
});
