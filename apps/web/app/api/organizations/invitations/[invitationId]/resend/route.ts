import { NextRequest } from 'next/server';
import { forwardInvitationAction } from '../../invitation-action';

export async function POST(
  request: NextRequest,
  context: RouteContext<'/api/organizations/invitations/[invitationId]/resend'>,
) {
  const { invitationId } = await context.params;
  return forwardInvitationAction(request, invitationId, 'resend');
}
