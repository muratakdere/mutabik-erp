import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleKey } from '@prisma/client';
import { PermissionsGuard } from './permissions.guard';
import { PERMISSIONS } from './permissions';

function createContext(request: unknown): ExecutionContext {
  return {
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('allows an endpoint without required permissions', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(guard.canActivate(createContext({}))).toBe(true);
  });

  it('allows a role with the required permission', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue([PERMISSIONS.PURCHASE_APPROVE]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          organization: { role: RoleKey.PURCHASE_MANAGER },
        }),
      ),
    ).toBe(true);
  });

  it('allows a purchase manager to create purchase orders', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([PERMISSIONS.PURCHASE_CREATE]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(guard.canActivate(createContext({ organization: { role: RoleKey.PURCHASE_MANAGER } }))).toBe(true);
  });

  it('rejects a viewer from creating purchase orders', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([PERMISSIONS.PURCHASE_CREATE]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() => guard.canActivate(createContext({ organization: { role: RoleKey.VIEWER } })))
      .toThrow(ForbiddenException);
  });

  it('rejects a role without the required permission', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue([PERMISSIONS.PURCHASE_APPROVE]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          organization: { role: RoleKey.VIEWER },
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects when organization context is missing', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue([PERMISSIONS.PURCHASE_APPROVE]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() => guard.canActivate(createContext({}))).toThrow(
      ForbiddenException,
    );
  });
});
