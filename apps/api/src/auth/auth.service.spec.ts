import { ConflictException } from '@nestjs/common';
import { Prisma, RoleKey } from '@prisma/client';
import { PrismaService } from '../common/database/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

describe('AuthService', () => {
  const registerDto = {
    email: 'founder@mutabik.test',
    password: 'strong-password',
    firstName: 'Murat',
    lastName: 'Akdere',
    organizationName: 'Mutabik Demo',
    organizationSlug: 'mutabik-demo',
  };

  it('creates user, organization, and owner membership in a transaction', async () => {
    const tx = {
      user: {
        create: jest.fn().mockResolvedValue({
          id: 'user_1',
          email: registerDto.email,
          firstName: registerDto.firstName,
          lastName: registerDto.lastName,
        }),
      },
      organization: {
        create: jest.fn().mockResolvedValue({
          id: 'org_1',
          name: registerDto.organizationName,
          slug: registerDto.organizationSlug,
        }),
      },
      membership: {
        create: jest.fn().mockResolvedValue({
          id: 'membership_1',
          role: RoleKey.OWNER,
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    } as unknown as PrismaService;

    const passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
    } as unknown as PasswordService;

    const service = new AuthService(prisma, passwordService);

    const result = await service.register(registerDto);

    expect(passwordService.hash).toHaveBeenCalledWith(registerDto.password);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        email: registerDto.email,
        passwordHash: 'hashed-password',
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
    });
    expect(tx.organization.create).toHaveBeenCalledWith({
      data: {
        name: registerDto.organizationName,
        slug: registerDto.organizationSlug,
      },
    });
    expect(tx.membership.create).toHaveBeenCalledWith({
      data: {
        organizationId: 'org_1',
        userId: 'user_1',
        role: RoleKey.OWNER,
      },
    });
    expect(result).toEqual({
      user: {
        id: 'user_1',
        email: registerDto.email,
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
      organization: {
        id: 'org_1',
        name: registerDto.organizationName,
        slug: registerDto.organizationSlug,
      },
      membership: {
        id: 'membership_1',
        role: RoleKey.OWNER,
      },
    });
  });

  it('maps unique constraint errors to conflict responses', async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        clientVersion: '6.12.0',
        code: 'P2002',
        meta: { target: ['email'] },
      },
    );

    const prisma = {
      $transaction: jest.fn().mockRejectedValue(uniqueError),
    } as unknown as PrismaService;

    const passwordService = {
      hash: jest.fn().mockResolvedValue('hashed-password'),
    } as unknown as PasswordService;

    const service = new AuthService(prisma, passwordService);

    await expect(service.register(registerDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
