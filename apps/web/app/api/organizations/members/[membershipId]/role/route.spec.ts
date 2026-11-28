import { NextRequest } from 'next/server';
import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { PATCH as updateRole } from './route';
import { PATCH as updateStatus } from '../status/route';

jest.mock('next/server', () => ({
  ...jest.requireActual('next/server'),
  connection: async () => undefined,
}));
jest.mock('@/lib/authenticated-session', () => ({
  getAuthenticatedSession: jest.fn(),
}));
jest.mock('@/lib/session-store', () => ({
  deleteSession: jest.fn(),
}));

describe('BFF organization membership updates', () => {
  const sessionId = 'membership-session-id';
  const session = {
    userId: 'actor-user-id',
    accessToken: 'membership-access-token',
    refreshToken: 'membership-refresh-token',
    accessTokenExpiresAt: Date.now() + 15 * 60 * 1000,
    activeOrganizationId: 'org-members-test',
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    absoluteExpiresAt: Date.now() + 12 * 60 * 60 * 1000,
  };

  beforeEach(() => {
    jest.mocked(getAuthenticatedSession).mockResolvedValue(session);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('checks Origin and allowlists role fields before forwarding', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const foreignOrigin = await updateRole(new NextRequest('http://localhost:3001/api/organizations/members/m-1/role', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'https://attacker.example' },
      body: JSON.stringify({ role: 'ADMIN' }),
    }), { params: Promise.resolve({ membershipId: 'm-1' }) });
    const extraField = await updateRole(new NextRequest('http://localhost:3001/api/organizations/members/m-1/role', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ role: 'ADMIN', organizationId: 'org-other' }),
    }), { params: Promise.resolve({ membershipId: 'm-1' }) });

    expect(foreignOrigin.status).toBe(403);
    expect(extraField.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('forwards valid role changes with the session organization and encoded membership ID', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ membershipId: 'member/1', role: 'SALES_MANAGER' }), { status: 200 }),
    );
    const response = await updateRole(new NextRequest('http://localhost:3001/api/organizations/members/member%2F1/role', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ role: 'SALES_MANAGER' }),
    }), { params: Promise.resolve({ membershipId: 'member/1' }) });

    expect(response.status).toBe(200);
    expect(upstream).toHaveBeenCalledWith(
      expect.stringMatching(/\/organizations\/members\/member%2F1\/role$/),
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer membership-access-token',
          'X-Organization-Id': 'org-members-test',
        }),
        body: JSON.stringify({ role: 'SALES_MANAGER' }),
        cache: 'no-store',
      }),
    );
  });

  it('accepts only ACTIVE or SUSPENDED for a status update', async () => {
    const upstream = jest.spyOn(globalThis, 'fetch');
    const invalid = await updateStatus(new NextRequest('http://localhost:3001/api/organizations/members/m-1/status', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ status: 'DELETED' }),
    }), { params: Promise.resolve({ membershipId: 'm-1' }) });

    expect(invalid.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'Forbidden resource.'],
    [404, 'Membership not found.'],
  ])('preserves the API %i response', async (status, message) => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message }), { status }),
    );
    const response = await updateStatus(new NextRequest('http://localhost:3001/api/organizations/members/m-foreign/status', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    }), { params: Promise.resolve({ membershipId: 'm-foreign' }) });

    expect(response.status).toBe(status);
    expect((await response.json()).message).toBe(message);
  });

  it('clears the browser cookie when NestJS rejects the session token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized.' }), { status: 401 }),
    );
    jest.mocked(deleteSession).mockRejectedValueOnce(new Error('Redis unavailable'));
    const response = await updateRole(new NextRequest('http://localhost:3001/api/organizations/members/m-1/role', {
      method: 'PATCH',
      headers: { Cookie: `mutabik_session=${sessionId}`, Origin: 'http://localhost:3001' },
      body: JSON.stringify({ role: 'ADMIN' }),
    }), { params: Promise.resolve({ membershipId: 'm-1' }) });

    expect(response.status).toBe(401);
    expect(response.cookies.get('mutabik_session')?.value).toBe('');
  });
});
