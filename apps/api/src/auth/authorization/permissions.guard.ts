import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { OrganizationContext } from '../../organizations/types/organization-context.type';
import {
  Permission,
  roleHasPermission,
} from './permissions';
import { REQUIRED_PERMISSIONS_KEY } from './require-permissions.decorator';

type PermissionRequest = Request & {
  organization?: OrganizationContext;
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<PermissionRequest>();
    const role = request.organization?.role;

    if (!role) {
      throw new ForbiddenException('Organization context is required.');
    }

    const hasAllPermissions = requiredPermissions.every((permission) =>
      roleHasPermission(role, permission),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException('You do not have permission for this action.');
    }

    return true;
  }
}
