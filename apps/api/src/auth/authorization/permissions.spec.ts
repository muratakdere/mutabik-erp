import { RoleKey } from '@prisma/client';
import { PERMISSIONS, roleHasPermission } from './permissions';

describe('invoice permissions', () => {
  it('lets accounting create invoices without approving sales or purchases', () => {
    expect(roleHasPermission(RoleKey.ACCOUNTANT, PERMISSIONS.SALES_INVOICE_CREATE)).toBe(true);
    expect(roleHasPermission(RoleKey.ACCOUNTANT, PERMISSIONS.SUPPLIER_INVOICE_CREATE)).toBe(true);
    expect(roleHasPermission(RoleKey.ACCOUNTANT, PERMISSIONS.SALES_APPROVE)).toBe(false);
    expect(roleHasPermission(RoleKey.ACCOUNTANT, PERMISSIONS.PURCHASE_APPROVE)).toBe(false);
  });

  it('keeps invoice creation away from sales reps and viewers', () => {
    for (const role of [RoleKey.SALES_REP, RoleKey.VIEWER]) {
      expect(roleHasPermission(role, PERMISSIONS.SALES_INVOICE_CREATE)).toBe(false);
      expect(roleHasPermission(role, PERMISSIONS.SUPPLIER_INVOICE_CREATE)).toBe(false);
    }
  });
});
