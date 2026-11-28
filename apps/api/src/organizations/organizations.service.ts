import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MembershipStatus, OrganizationStatus, Prisma, RoleKey } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { OrganizationSummary } from './types/organization-summary.type';
import { OrganizationMemberResponse } from './types/organization-member-response.type';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { UpdateMemberStatusDto } from './dto/update-member-status.dto';

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async listForUser(userId: string): Promise<OrganizationSummary[]> {
    const memberships = await this.prisma.membership.findMany({
      where: {
        userId,
        status: MembershipStatus.ACTIVE,
        organization: { status: OrganizationStatus.ACTIVE },
      },
      orderBy: { createdAt: 'asc' },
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

    return memberships.map((membership) => ({
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      role: membership.role,
    }));
  }

  async listMembers(
    organizationId: string,
  ): Promise<OrganizationMemberResponse[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        role: true,
        status: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    return memberships.map((membership) => this.toMemberResponse(membership));
  }

  async updateMemberRole(
    organizationId: string,
    membershipId: string,
    actorUserId: string,
    actorRole: RoleKey,
    dto: UpdateMemberRoleDto,
  ): Promise<OrganizationMemberResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationForMembershipChange(tx, organizationId);
      const membership = await tx.membership.findFirst({
        where: { id: membershipId, organizationId },
        include: { user: true },
      });

      if (!membership) {
        throw new NotFoundException('Organization membership not found.');
      }
      if (membership.userId === actorUserId) {
        throw new BadRequestException('You cannot change your own role.');
      }
      if (membership.role === RoleKey.OWNER && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can change an owner role.');
      }
      if (membership.role === RoleKey.ADMIN && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can change an admin role.');
      }
      if (dto.role === RoleKey.OWNER && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can assign the owner role.');
      }
      if (dto.role === RoleKey.ADMIN && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can assign the admin role.');
      }

      if (membership.role === RoleKey.OWNER && dto.role !== RoleKey.OWNER) {
        const ownerCount = await tx.membership.count({
          where: {
            organizationId,
            role: RoleKey.OWNER,
            status: MembershipStatus.ACTIVE,
          },
        });

        if (ownerCount <= 1) {
          throw new BadRequestException(
            'An organization must have at least one active owner.',
          );
        }
      }

      const updatedMembership = await tx.membership.update({
        where: { id: membership.id },
        data: { role: dto.role },
        include: { user: true },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'MEMBER_ROLE_CHANGED',
          entity: 'Membership',
          entityId: updatedMembership.id,
          before: { role: membership.role },
          after: { role: updatedMembership.role },
          metadata: {
            targetUserId: membership.userId,
            targetEmail: membership.user.email,
          },
        },
        tx,
      );

      return this.toMemberResponse(updatedMembership);
    });
  }

  async updateMemberStatus(
    organizationId: string,
    membershipId: string,
    actorUserId: string,
    actorRole: RoleKey,
    dto: UpdateMemberStatusDto,
  ): Promise<OrganizationMemberResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganizationForMembershipChange(tx, organizationId);
      const membership = await tx.membership.findFirst({
        where: { id: membershipId, organizationId },
        include: { user: true },
      });

      if (!membership) {
        throw new NotFoundException('Organization membership not found.');
      }
      if (membership.userId === actorUserId) {
        throw new BadRequestException('You cannot change your own status.');
      }
      if (membership.role === RoleKey.OWNER && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can change an owner status.');
      }
      if (membership.role === RoleKey.ADMIN && actorRole !== RoleKey.OWNER) {
        throw new ForbiddenException('Only an owner can change an admin status.');
      }

      if (
        membership.role === RoleKey.OWNER &&
        dto.status === MembershipStatus.SUSPENDED
      ) {
        const ownerCount = await tx.membership.count({
          where: {
            organizationId,
            role: RoleKey.OWNER,
            status: MembershipStatus.ACTIVE,
          },
        });

        if (ownerCount <= 1) {
          throw new BadRequestException(
            'An organization must have at least one active owner.',
          );
        }
      }

      const updatedMembership = await tx.membership.update({
        where: { id: membership.id },
        data: { status: dto.status },
        include: { user: true },
      });

      await this.auditLogsService.create(
        {
          organizationId,
          userId: actorUserId,
          action: 'MEMBER_STATUS_CHANGED',
          entity: 'Membership',
          entityId: updatedMembership.id,
          before: { status: membership.status },
          after: { status: updatedMembership.status },
          metadata: {
            targetUserId: membership.userId,
            targetEmail: membership.user.email,
          },
        },
        tx,
      );

      return this.toMemberResponse(updatedMembership);
    });
  }

  private async lockOrganizationForMembershipChange(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<void> {
    // Serialize membership role/status changes within this organization.
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "organizations"
      WHERE "id" = ${organizationId}
      FOR UPDATE
    `;
  }

  private toMemberResponse(membership: {
    id: string;
    role: RoleKey;
    status: MembershipStatus;
    createdAt: Date;
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
    };
  }): OrganizationMemberResponse {
    return {
      membershipId: membership.id,
      userId: membership.user.id,
      email: membership.user.email,
      firstName: membership.user.firstName,
      lastName: membership.user.lastName,
      role: membership.role,
      status: membership.status,
      joinedAt: membership.createdAt.toISOString(),
    };
  }
}
