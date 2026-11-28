import { ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { MembershipStatus, OrganizationStatus, RoleKey, UserStatus } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EmailService } from '../auth/email.service';
import { TokenService } from '../auth/token.service';
import { PasswordService } from '../auth/password.service';
import { PrismaService } from '../common/database/prisma.service';
import { OrganizationInvitationsService } from './organization-invitations.service';

function setup(actorRole: RoleKey = RoleKey.OWNER) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ name: 'Acme', status: OrganizationStatus.ACTIVE }]),
    membership: { findUnique: jest.fn()
      .mockResolvedValueOnce({ role: actorRole, status: MembershipStatus.ACTIVE }) },
    user: { findFirst: jest.fn().mockResolvedValue(null) },
    organizationInvitation: { upsert: jest.fn().mockResolvedValue({ id: 'invite_1' }) },
  };
  const invitationDetailsQuery = jest.fn();
  const prisma = {
    organizationInvitation: { findFirst: invitationDetailsQuery },
    $transaction: jest.fn(async (callback) => callback(tx)),
  } as unknown as PrismaService;
  const tokens = {
    createInvitationToken: jest.fn().mockReturnValue('raw-token'),
    hashInvitationToken: jest.fn().mockReturnValue('hashed-token'),
  } as unknown as TokenService;
  const emails = { sendInvitationEmail: jest.fn().mockResolvedValue(undefined) } as unknown as EmailService;
  const auditLogs = { create: jest.fn().mockResolvedValue({}) } as unknown as AuditLogsService;
  const service = new OrganizationInvitationsService(prisma, tokens, emails, auditLogs, {} as PasswordService);
  return { tx, tokens, emails, auditLogs, service, invitationDetailsQuery };
}

describe('OrganizationInvitationsService', () => {
  it('reveals only active invitation details to the token holder', async () => {
    const { tokens, service, invitationDetailsQuery } = setup();
    invitationDetailsQuery.mockResolvedValue({
      email: 'ada@example.test', role: RoleKey.ACCOUNTANT, organization: { name: 'Acme' },
    });

    await expect(service.getInvitationDetails('raw-token')).resolves.toEqual({
      email: 'ada@example.test', organizationName: 'Acme', role: RoleKey.ACCOUNTANT,
    });
    expect(tokens.hashInvitationToken).toHaveBeenCalledWith('raw-token');
    expect(invitationDetailsQuery).toHaveBeenCalledWith({
      where: {
        tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) },
        organization: { status: OrganizationStatus.ACTIVE },
      },
      select: { email: true, role: true, organization: { select: { name: true } } },
    });
  });

  it('stores a hashed invite and mails the raw token after commit', async () => {
    const { tx, emails, auditLogs, service } = setup();
    const dto = { email: 'ada@example.test', role: RoleKey.ACCOUNTANT };

    await expect(service.createInvitation('org_1', 'owner_1', dto))
      .resolves.toEqual({ message: 'Davet e-postası gönderildi.' });
    expect(tx.organizationInvitation.upsert).toHaveBeenCalledWith({
      where: { organizationId_email: { organizationId: 'org_1', email: dto.email } },
      create: expect.objectContaining({ tokenHash: 'hashed-token', role: dto.role }),
      update: expect.objectContaining({ tokenHash: 'hashed-token', role: dto.role }),
    });
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'INVITATION_CREATED', organizationId: 'org_1', entityId: 'invite_1',
    }), tx);
    expect(emails.sendInvitationEmail).toHaveBeenCalledWith(dto.email, 'Acme', 'raw-token');
    expect(tx.membership.findUnique).toHaveBeenCalledWith({
      where: { organizationId_userId: { organizationId: 'org_1', userId: 'owner_1' } },
      select: { role: true, status: true },
    });
  });

  it('does not let an admin invite another admin', async () => {
    const { tx, emails, service } = setup(RoleKey.ADMIN);
    await expect(service.createInvitation('org_1', 'admin_1', {
      email: 'ada@example.test', role: RoleKey.ADMIN,
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.organizationInvitation.upsert).not.toHaveBeenCalled();
    expect(emails.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('rejects an already enrolled user, including suspended members', async () => {
    const { tx, emails, service } = setup();
    tx.user.findFirst.mockResolvedValue({ id: 'user_2' });
    tx.membership.findUnique.mockResolvedValueOnce({ id: 'membership_2' });
    await expect(service.createInvitation('org_1', 'owner_1', {
      email: 'ada@example.test', role: RoleKey.VIEWER,
    })).rejects.toBeInstanceOf(ConflictException);
    expect(emails.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it('reports email delivery failure without claiming the invite was sent', async () => {
    const { emails, service } = setup();
    jest.mocked(emails.sendInvitationEmail).mockRejectedValue(new Error('SMTP failed'));
    await expect(service.createInvitation('org_1', 'owner_1', {
      email: 'ada@example.test', role: RoleKey.VIEWER,
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

function setupAcceptance() {
  const invitation = {
    id: 'invite_1', organizationId: 'org_1', email: 'ada@example.test', role: RoleKey.ACCOUNTANT,
  };
  const tx = {
    organizationInvitation: {
      findFirst: jest.fn().mockResolvedValue(invitation),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ status: OrganizationStatus.ACTIVE }]),
    user: { findUnique: jest.fn().mockResolvedValue({
      email: 'ada@example.test', status: UserStatus.ACTIVE, emailVerifiedAt: new Date(),
    }) },
    membership: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'membership_1' }),
    },
  };
  const prisma = { $transaction: jest.fn(async (callback) => callback(tx)) } as unknown as PrismaService;
  const tokens = { hashInvitationToken: jest.fn().mockReturnValue('hashed-token') } as unknown as TokenService;
  const auditLogs = { create: jest.fn().mockResolvedValue({}) } as unknown as AuditLogsService;
  const service = new OrganizationInvitationsService(prisma, tokens, {} as EmailService, auditLogs, {} as PasswordService);
  return { tx, tokens, auditLogs, service };
}

describe('existing user invitation acceptance', () => {
  it('atomically claims the token, creates a membership and audits it', async () => {
    const { tx, tokens, auditLogs, service } = setupAcceptance();
    await expect(service.acceptExistingUserInvitation('user_1', 'raw-token'))
      .resolves.toEqual({ organizationId: 'org_1' });
    expect(tokens.hashInvitationToken).toHaveBeenCalledWith('raw-token');
    expect(tx.organizationInvitation.findFirst).toHaveBeenCalledWith({
      where: { tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) } },
      select: { id: true, organizationId: true, email: true, role: true },
    });
    expect(tx.organizationInvitation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'invite_1', tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) } },
    });
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: { organizationId: 'org_1', userId: 'user_1', role: RoleKey.ACCOUNTANT },
    });
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'INVITATION_ACCEPTED', organizationId: 'org_1', entityId: 'membership_1',
    }), tx);
  });

  it('rejects a different signed-in email without consuming the invitation', async () => {
    const { tx, service } = setupAcceptance();
    tx.user.findUnique.mockResolvedValue({
      email: 'other@example.test', status: UserStatus.ACTIVE, emailVerifiedAt: new Date(),
    });
    await expect(service.acceptExistingUserInvitation('user_2', 'raw-token'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.organizationInvitation.deleteMany).not.toHaveBeenCalled();
    expect(tx.membership.create).not.toHaveBeenCalled();
  });

  it('does not accept an expired or already claimed token', async () => {
    const { tx, service } = setupAcceptance();
    tx.organizationInvitation.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.acceptExistingUserInvitation('user_1', 'raw-token'))
      .rejects.toThrow('invalid or expired');
    expect(tx.membership.create).not.toHaveBeenCalled();
  });

  it('does not create a second membership for an existing member', async () => {
    const { tx, service } = setupAcceptance();
    tx.membership.findUnique.mockResolvedValue({ id: 'membership_existing' });
    await expect(service.acceptExistingUserInvitation('user_1', 'raw-token'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.organizationInvitation.deleteMany).not.toHaveBeenCalled();
  });

  it('does not add a member to an inactive organization', async () => {
    const { tx, service } = setupAcceptance();
    tx.$queryRaw.mockResolvedValue([{ status: OrganizationStatus.INACTIVE }]);
    await expect(service.acceptExistingUserInvitation('user_1', 'raw-token'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.organizationInvitation.deleteMany).not.toHaveBeenCalled();
    expect(tx.membership.create).not.toHaveBeenCalled();
  });
});

function setupNewAcceptance() {
  const invitation = {
    id: 'invite_1', organizationId: 'org_1', email: 'ada@example.test', role: RoleKey.ACCOUNTANT,
  };
  const tx = {
    organizationInvitation: {
      findFirst: jest.fn().mockResolvedValue(invitation),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ status: OrganizationStatus.ACTIVE }]),
    user: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'user_1' }),
    },
    membership: { create: jest.fn().mockResolvedValue({ id: 'membership_1' }) },
    pendingRegistration: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const prisma = { $transaction: jest.fn(async (callback) => callback(tx)) } as unknown as PrismaService;
  const tokens = { hashInvitationToken: jest.fn().mockReturnValue('hashed-token') } as unknown as TokenService;
  const auditLogs = { create: jest.fn().mockResolvedValue({}) } as unknown as AuditLogsService;
  const passwords = { hash: jest.fn().mockResolvedValue('hashed-password') } as unknown as PasswordService;
  const service = new OrganizationInvitationsService(prisma, tokens, {} as EmailService, auditLogs, passwords);
  const dto = { token: 'raw-token', firstName: 'Ada', lastName: 'Yılmaz', password: 'long-password' };
  return { tx, tokens, auditLogs, passwords, service, dto };
}

describe('new user invitation acceptance', () => {
  it('creates a verified account and membership in the same transaction', async () => {
    const { tx, auditLogs, passwords, service, dto } = setupNewAcceptance();
    await expect(service.acceptNewUserInvitation(dto)).resolves.toEqual({ organizationId: 'org_1' });
    expect(passwords.hash).toHaveBeenCalledWith(dto.password);
    expect(tx.user.create).toHaveBeenCalledWith({ data: {
      email: 'ada@example.test', firstName: 'Ada', lastName: 'Yılmaz',
      passwordHash: 'hashed-password', emailVerifiedAt: expect.any(Date),
    } });
    expect(tx.membership.create).toHaveBeenCalledWith({ data: {
      organizationId: 'org_1', userId: 'user_1', role: RoleKey.ACCOUNTANT,
    } });
    expect(tx.pendingRegistration.deleteMany).toHaveBeenCalledWith({
      where: { email: 'ada@example.test' },
    });
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({
      action: 'INVITATION_ACCEPTED', userId: 'user_1', entityId: 'membership_1',
    }), tx);
    expect(tx.organizationInvitation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'invite_1', tokenHash: 'hashed-token', expiresAt: { gt: expect.any(Date) } },
    });
  });

  it('does not create an account for an invalid or already claimed link', async () => {
    const { tx, service, dto } = setupNewAcceptance();
    tx.organizationInvitation.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.acceptNewUserInvitation(dto)).rejects.toThrow('invalid or expired');
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.membership.create).not.toHaveBeenCalled();
  });

  it('redirects an existing account to sign in without consuming the link', async () => {
    const { tx, service, dto } = setupNewAcceptance();
    tx.user.findFirst.mockResolvedValue({ id: 'user_existing' });
    await expect(service.acceptNewUserInvitation(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.findFirst).toHaveBeenCalledWith({
      where: { email: { equals: 'ada@example.test', mode: 'insensitive' } },
      select: { id: true },
    });
    expect(tx.organizationInvitation.deleteMany).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });
});
