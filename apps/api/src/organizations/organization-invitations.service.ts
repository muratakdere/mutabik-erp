import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MembershipStatus, OrganizationStatus, Prisma, RoleKey, UserStatus } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EmailService } from '../auth/email.service';
import { TokenService } from '../auth/token.service';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../common/database/prisma.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { AcceptNewInvitationDto } from './dto/accept-new-invitation.dto';
import { ListInvitationsQueryDto } from './dto/list-invitations-query.dto';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class OrganizationInvitationsService {
  private readonly logger = new Logger(OrganizationInvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly emails: EmailService,
    private readonly auditLogs: AuditLogsService,
    private readonly passwords: PasswordService,
  ) {}

  async getInvitationDetails(token: string): Promise<{
    email: string;
    organizationName: string;
    role: RoleKey;
  }> {
    const invitation = await this.prisma.organizationInvitation.findFirst({
      where: {
        tokenHash: this.tokens.hashInvitationToken(token),
        expiresAt: { gt: new Date() },
        organization: { status: OrganizationStatus.ACTIVE },
      },
      select: { email: true, role: true, organization: { select: { name: true } } },
    });
    if (!invitation) {
      throw new BadRequestException('Invitation link is invalid or expired.');
    }
    return {
      email: invitation.email,
      organizationName: invitation.organization.name,
      role: invitation.role,
    };
  }

  async createInvitation(
    organizationId: string,
    actorUserId: string,
    dto: CreateInvitationDto,
  ): Promise<{ message: string }> {
    const token = this.tokens.createInvitationToken();
    const tokenHash = this.tokens.hashInvitationToken(token);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    const organizationName = await this.prisma.$transaction(async (tx) => {
      const actor = await this.lockAndCheckManager(tx, organizationId, actorUserId);
      this.checkInviteRole(actor.role, dto.role);

      const existingUser = await tx.user.findFirst({
        where: { email: { equals: dto.email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingUser) {
        const existingMembership = await tx.membership.findUnique({
          where: { organizationId_userId: { organizationId, userId: existingUser.id } },
          select: { id: true },
        });
        if (existingMembership) {
          throw new ConflictException('This email already belongs to this organization.');
        }
      }

      const invitation = await tx.organizationInvitation.upsert({
        where: { organizationId_email: { organizationId, email: dto.email } },
        create: { organizationId, email: dto.email, role: dto.role,
          tokenHash, expiresAt, invitedByUserId: actorUserId },
        update: { role: dto.role, tokenHash, expiresAt, invitedByUserId: actorUserId },
      });
      await this.auditLogs.create({
        organizationId,
        userId: actorUserId,
        action: 'INVITATION_CREATED',
        entity: 'OrganizationInvitation',
        entityId: invitation.id,
        after: { email: dto.email, role: dto.role, expiresAt: expiresAt.toISOString() },
      }, tx);

      return actor.organizationName;
    });

    try {
      await this.emails.sendInvitationEmail(dto.email, organizationName, token);
    } catch (error) {
      this.logger.error('Invitation email could not be sent.', error instanceof Error ? error.stack : undefined);
      throw new ServiceUnavailableException('Invitation email could not be sent. Please retry.');
    }

    return { message: 'Davet e-postası gönderildi.' };
  }

  async listInvitations(organizationId: string, query: ListInvitationsQueryDto) {
    const where = { organizationId };
    const [total, invitations] = await Promise.all([
      this.prisma.organizationInvitation.count({ where }),
      this.prisma.organizationInvitation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      }),
    ]);
    const now = Date.now();
    return {
      data: invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        createdAt: invitation.createdAt.toISOString(),
        expiresAt: invitation.expiresAt.toISOString(),
        status: invitation.expiresAt.getTime() > now ? 'PENDING' : 'EXPIRED',
      })),
      meta: { page: query.page, limit: query.limit, total,
        totalPages: Math.ceil(total / query.limit) },
    };
  }

  async resendInvitation(
    organizationId: string,
    invitationId: string,
    actorUserId: string,
  ): Promise<{ message: string }> {
    const token = this.tokens.createInvitationToken();
    const tokenHash = this.tokens.hashInvitationToken(token);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const target = await this.prisma.$transaction(async (tx) => {
      const actor = await this.lockAndCheckManager(tx, organizationId, actorUserId);
      const invitation = await tx.organizationInvitation.findFirst({
        where: { id: invitationId, organizationId },
        select: { id: true, email: true, role: true, expiresAt: true },
      });
      if (!invitation) throw new NotFoundException('Invitation not found.');
      this.checkInviteRole(actor.role, invitation.role);

      const existingUser = await tx.user.findFirst({
        where: { email: { equals: invitation.email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingUser) {
        const membership = await tx.membership.findUnique({
          where: { organizationId_userId: { organizationId, userId: existingUser.id } },
          select: { id: true },
        });
        if (membership) throw new ConflictException('This email already belongs to this organization.');
      }

      await tx.organizationInvitation.update({
        where: { id: invitation.id },
        data: { tokenHash, expiresAt, invitedByUserId: actorUserId },
      });
      await this.auditLogs.create({
        organizationId, userId: actorUserId, action: 'INVITATION_RESENT',
        entity: 'OrganizationInvitation', entityId: invitation.id,
        before: { expiresAt: invitation.expiresAt.toISOString() },
        after: { email: invitation.email, role: invitation.role, expiresAt: expiresAt.toISOString() },
      }, tx);
      return { email: invitation.email, organizationName: actor.organizationName };
    });

    try {
      await this.emails.sendInvitationEmail(target.email, target.organizationName, token);
    } catch (error) {
      this.logger.error('Invitation resend email could not be sent.', error instanceof Error ? error.stack : undefined);
      throw new ServiceUnavailableException('Invitation email could not be sent. Please retry.');
    }
    return { message: 'Davet e-postası yeniden gönderildi.' };
  }

  async revokeInvitation(
    organizationId: string,
    invitationId: string,
    actorUserId: string,
  ): Promise<{ message: string }> {
    await this.prisma.$transaction(async (tx) => {
      const actor = await this.lockAndCheckManager(tx, organizationId, actorUserId);
      const invitation = await tx.organizationInvitation.findFirst({
        where: { id: invitationId, organizationId },
        select: { id: true, email: true, role: true },
      });
      if (!invitation) throw new NotFoundException('Invitation not found.');
      this.checkInviteRole(actor.role, invitation.role);
      await tx.organizationInvitation.delete({ where: { id: invitation.id } });
      await this.auditLogs.create({
        organizationId, userId: actorUserId, action: 'INVITATION_REVOKED',
        entity: 'OrganizationInvitation', entityId: invitation.id,
        before: { email: invitation.email, role: invitation.role },
      }, tx);
    });
    return { message: 'Davet iptal edildi.' };
  }

  private async lockAndCheckManager(
    tx: Prisma.TransactionClient,
    organizationId: string,
    actorUserId: string,
  ): Promise<{ organizationName: string; role: RoleKey }> {
    // Serialize invitation changes with acceptance and membership role/status changes.
    const [organization] = await tx.$queryRaw<Array<{ name: string; status: OrganizationStatus }>>`
      SELECT "name", "status"
      FROM "organizations"
      WHERE "id" = ${organizationId}
      FOR UPDATE
    `;
    if (!organization || organization.status !== OrganizationStatus.ACTIVE) {
      throw new ForbiddenException('Organization is not active.');
    }
    const actor = await tx.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: actorUserId } },
      select: { role: true, status: true },
    });
    if (!actor || actor.status !== MembershipStatus.ACTIVE ||
        (actor.role !== RoleKey.OWNER && actor.role !== RoleKey.ADMIN)) {
      throw new ForbiddenException('You cannot manage invitations in this organization.');
    }
    return { organizationName: organization.name, role: actor.role };
  }

  private checkInviteRole(actorRole: RoleKey, inviteRole: RoleKey): void {
    if ((inviteRole === RoleKey.OWNER || inviteRole === RoleKey.ADMIN) && actorRole !== RoleKey.OWNER) {
      throw new ForbiddenException('Only an owner can manage this invitation.');
    }
  }

  async acceptExistingUserInvitation(
    userId: string,
    token: string,
  ): Promise<{ organizationId: string }> {
    const tokenHash = this.tokens.hashInvitationToken(token);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const invitation = await tx.organizationInvitation.findFirst({
        where: { tokenHash, expiresAt: { gt: now } },
        select: { id: true, organizationId: true, email: true, role: true },
      });
      if (!invitation) {
        throw new BadRequestException('Invitation link is invalid or expired.');
      }

      // Invite creation and membership role/status changes also lock this row.
      const [organization] = await tx.$queryRaw<Array<{ status: OrganizationStatus }>>`
        SELECT "status"
        FROM "organizations"
        WHERE "id" = ${invitation.organizationId}
        FOR UPDATE
      `;
      if (!organization || organization.status !== OrganizationStatus.ACTIVE) {
        throw new ForbiddenException('Organization is not active.');
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { email: true, status: true, emailVerifiedAt: true },
      });
      if (!user || user.status !== UserStatus.ACTIVE || !user.emailVerifiedAt ||
          user.email.toLowerCase() !== invitation.email) {
        throw new ForbiddenException('This invitation belongs to another email address.');
      }

      const membership = await tx.membership.findUnique({
        where: { organizationId_userId: { organizationId: invitation.organizationId, userId } },
        select: { id: true },
      });
      if (membership) {
        throw new ConflictException('You already belong to this organization.');
      }

      const claimed = await tx.organizationInvitation.deleteMany({
        where: { id: invitation.id, tokenHash, expiresAt: { gt: now } },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Invitation link is invalid or expired.');
      }

      const created = await tx.membership.create({
        data: { organizationId: invitation.organizationId, userId, role: invitation.role },
      });
      await this.auditLogs.create({
        organizationId: invitation.organizationId,
        userId,
        action: 'INVITATION_ACCEPTED',
        entity: 'Membership',
        entityId: created.id,
        after: { email: invitation.email, role: invitation.role },
      }, tx);

      return { organizationId: invitation.organizationId };
    });
  }

  async acceptNewUserInvitation(
    dto: AcceptNewInvitationDto,
  ): Promise<{ organizationId: string }> {
    const tokenHash = this.tokens.hashInvitationToken(dto.token);
    const now = new Date();
    const passwordHash = await this.passwords.hash(dto.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const invitation = await tx.organizationInvitation.findFirst({
          where: { tokenHash, expiresAt: { gt: now } },
          select: { id: true, organizationId: true, email: true, role: true },
        });
        if (!invitation) {
          throw new BadRequestException('Invitation link is invalid or expired.');
        }

        const [organization] = await tx.$queryRaw<Array<{ status: OrganizationStatus }>>`
          SELECT "status"
          FROM "organizations"
          WHERE "id" = ${invitation.organizationId}
          FOR UPDATE
        `;
        if (!organization || organization.status !== OrganizationStatus.ACTIVE) {
          throw new ForbiddenException('Organization is not active.');
        }

        const existingUser = await tx.user.findFirst({
          where: { email: { equals: invitation.email, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingUser) {
          throw new ConflictException('An account with this email already exists. Sign in to accept the invitation.');
        }

        const claimed = await tx.organizationInvitation.deleteMany({
          where: { id: invitation.id, tokenHash, expiresAt: { gt: now } },
        });
        if (claimed.count !== 1) {
          throw new BadRequestException('Invitation link is invalid or expired.');
        }

        const user = await tx.user.create({
          data: {
            email: invitation.email,
            firstName: dto.firstName,
            lastName: dto.lastName,
            passwordHash,
            emailVerifiedAt: now,
          },
        });
        const membership = await tx.membership.create({
          data: { organizationId: invitation.organizationId, userId: user.id, role: invitation.role },
        });
        // A separate owner signup started for the same mailbox must not be usable later.
        await tx.pendingRegistration.deleteMany({ where: { email: invitation.email } });
        await this.auditLogs.create({
          organizationId: invitation.organizationId,
          userId: user.id,
          action: 'INVITATION_ACCEPTED',
          entity: 'Membership',
          entityId: membership.id,
          after: { email: invitation.email, role: invitation.role },
        }, tx);

        return { organizationId: invitation.organizationId };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists. Sign in to accept the invitation.');
      }
      throw error;
    }
  }
}
