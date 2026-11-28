import { NextRequest } from 'next/server';
import { forwardInvitationAction } from '../invitation-action';

export async function DELETE(
  request: NextRequest,
  context: RouteContext<'/api/organizations/invitations/[invitationId]'>,
) {
  const { invitationId } = await context.params;
  return forwardInvitationAction(request, invitationId, 'revoke');
}
