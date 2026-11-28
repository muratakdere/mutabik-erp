import { forwardMembershipUpdate } from '../../membership-update';
import { NextRequest } from 'next/server';

type RouteContext = { params: Promise<{ membershipId: string }> };

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const { membershipId } = await params;
  return forwardMembershipUpdate(request, membershipId, 'status');
}
