import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { MembershipStatus, OrganizationStatus } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../common/database/prisma.service';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { OrganizationContext } from './types/organization-context.type';

type OrganizationRequest = Request & {
  user?: AuthenticatedUser;
  organization?: OrganizationContext;
};

@Injectable()
export class OrganizationContextGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OrganizationRequest>();
    const userId = request.user?.id;
    const organizationId = request.headers['x-organization-id'];

    if (!userId) {
      throw new ForbiddenException('Authenticated user is required.');
    }

    if (typeof organizationId !== 'string' || !organizationId.trim()) {
      throw new BadRequestException('X-Organization-Id header is required.');
    }

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId,
        organizationId: organizationId.trim(),
        status: MembershipStatus.ACTIVE,
        organization: { status: OrganizationStatus.ACTIVE },
      },
      select: {
        role: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'You do not have access to this organization.',
      );
    }

    request.organization = {
      ...membership.organization,
      role: membership.role,
    };
    return true;
  }
}
