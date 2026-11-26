import { GUARDS_METADATA } from '@nestjs/common/constants';
import { PERMISSIONS } from '../auth/authorization/permissions';
import { PermissionsGuard } from '../auth/authorization/permissions.guard';
import { REQUIRED_PERMISSIONS_KEY } from '../auth/authorization/require-permissions.decorator';
import { PurchaseOrdersController } from './purchase-orders.controller';

describe('PurchaseOrdersController authorization metadata', () => {
  it('requires purchase.read and runs PermissionsGuard for order listing', () => {
    const handler = PurchaseOrdersController.prototype.list;

    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler)).toEqual([
      PERMISSIONS.PURCHASE_READ,
    ]);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(PermissionsGuard);
  });

  it('requires purchase.read and runs PermissionsGuard for order details', () => {
    const handler = PurchaseOrdersController.prototype.getOne;

    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler)).toEqual([
      PERMISSIONS.PURCHASE_READ,
    ]);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(PermissionsGuard);
  });

  it('requires purchase.create and runs PermissionsGuard for order creation', () => {
    const handler = PurchaseOrdersController.prototype.create;

    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler)).toEqual([
      PERMISSIONS.PURCHASE_CREATE,
    ]);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(PermissionsGuard);
  });
});
