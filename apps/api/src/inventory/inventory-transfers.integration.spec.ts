import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { InventoryMovementType, PrismaClient } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { PrismaService } from '../common/database/prisma.service';
import { InventoryTransfersService } from './inventory-transfers.service';

const testDatabaseUrl = process.env.INTEGRATION_TEST_DATABASE_URL;

if (testDatabaseUrl && new URL(testDatabaseUrl).pathname !== '/mutabik_integration_test') {
  throw new Error('Integration tests must use the mutabik_integration_test database.');
}

const describeWithDatabase = testDatabaseUrl ? describe : describe.skip;

describeWithDatabase('InventoryTransfersService (PostgreSQL)', () => {
  const prisma = new PrismaClient(
    testDatabaseUrl ? { datasources: { db: { url: testDatabaseUrl } } } : undefined,
  );
  const service = new InventoryTransfersService(
    prisma as PrismaService,
    new AuditLogsService(prisma as PrismaService),
  );
  const suffix = randomUUID();
  let organizationId: string | undefined;
  let userId: string | undefined;

  beforeAll(async () => {
    await prisma.$connect();
    const organization = await prisma.organization.create({
      data: { name: 'Transfer integration test', slug: `transfer-test-${suffix}` },
    });
    organizationId = organization.id;
    const user = await prisma.user.create({
      data: {
        email: `transfer-test-${suffix}@example.invalid`,
        passwordHash: 'unused-in-integration-test',
        firstName: 'Transfer',
        lastName: 'Test',
      },
    });
    userId = user.id;
  }, 30_000);

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.inventoryMovement.deleteMany({ where: { organizationId } });
        await prisma.inventoryBalance.deleteMany({ where: { organizationId } });
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.warehouse.deleteMany({ where: { organizationId } });
        await prisma.product.deleteMany({ where: { organizationId } });
        await prisma.organization.delete({ where: { id: organizationId } });
      }
      if (userId) {
        await prisma.user.delete({ where: { id: userId } });
      }
    } finally {
      await prisma.$disconnect();
    }
  }, 30_000);

  it('serializes concurrent transfers and keeps stock, movements and audit consistent', async () => {
    const product = await prisma.product.create({
      data: {
        organizationId: organizationId!,
        sku: 'TRANSFER-1',
        name: 'Transfer test product',
        unit: 'adet',
        purchasePrice: 10,
        salePrice: 20,
      },
    });
    const source = await prisma.warehouse.create({
      data: { organizationId: organizationId!, code: 'SOURCE', name: 'Source' },
    });
    const destination = await prisma.warehouse.create({
      data: { organizationId: organizationId!, code: 'DEST', name: 'Destination' },
    });
    await prisma.inventoryBalance.createMany({
      data: [
        { organizationId: organizationId!, productId: product.id, warehouseId: source.id, onHand: 6, reserved: 1 },
        { organizationId: organizationId!, productId: product.id, warehouseId: destination.id, onHand: 2 },
      ],
    });

    const transfer = {
      productId: product.id,
      sourceWarehouseId: source.id,
      destinationWarehouseId: destination.id,
      quantity: 4,
      reason: 'Concurrent transfer test',
    };
    const results = await Promise.allSettled([
      service.transfer(organizationId!, userId!, transfer),
      service.transfer(organizationId!, userId!, transfer),
    ]);

    const successes = results.filter((result) => result.status === 'fulfilled');
    const failures = results.filter((result) => result.status === 'rejected');
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].reason).toBeInstanceOf(ConflictException);

    const balances = await prisma.inventoryBalance.findMany({
      where: { organizationId: organizationId!, productId: product.id },
    });
    const sourceBalance = balances.find((balance) => balance.warehouseId === source.id);
    const destinationBalance = balances.find((balance) => balance.warehouseId === destination.id);
    expect(balances).toHaveLength(2);
    expect(sourceBalance?.onHand.toString()).toBe('2');
    expect(sourceBalance?.reserved.toString()).toBe('1');
    expect(destinationBalance?.onHand.toString()).toBe('6');
    expect(destinationBalance?.reserved.toString()).toBe('0');

    const movements = await prisma.inventoryMovement.findMany({
      where: { organizationId: organizationId!, productId: product.id },
    });
    expect(movements).toHaveLength(2);
    expect(movements.map((movement) => movement.type).sort()).toEqual([
      InventoryMovementType.TRANSFER_IN,
      InventoryMovementType.TRANSFER_OUT,
    ]);
    expect(movements.map((movement) => movement.onHandDelta.toString()).sort()).toEqual(['-4', '4']);
    expect(movements[0].referenceId).toBe(successes[0].value.transferId);
    expect(movements[1].referenceId).toBe(successes[0].value.transferId);

    const audits = await prisma.auditLog.findMany({
      where: { organizationId: organizationId!, action: 'INVENTORY_TRANSFERRED' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].entityId).toBe(successes[0].value.transferId);
  }, 30_000);
});
