import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  await connection();

  const pageParameter = request.nextUrl.searchParams.get('page') ?? '1';
  const page = Number(pageParameter);
  if (!Number.isSafeInteger(page) || page < 1) {
    return NextResponse.json(
      { message: 'Page must be a positive integer.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Could not load inventory balances right now.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!session) {
    const response = NextResponse.json(
      { message: 'Session expired.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
    clearSessionCookie(response);
    return response;
  }

  if (!session.activeOrganizationId) {
    return NextResponse.json(
      { message: 'Select an organization to view inventory balances.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const upstreamUrl = new URL(`${apiUrl}/inventory/balances`);
    upstreamUrl.searchParams.set('page', String(page));
    upstreamUrl.searchParams.set('limit', '20');

    const upstreamResponse = await fetch(upstreamUrl, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstreamResponse.json().catch(() => null);

    if (!upstreamResponse.ok) {
      const response = NextResponse.json(
        { message: body?.message ?? 'Could not load inventory balances.' },
        {
          status: upstreamResponse.status,
          headers: { 'Cache-Control': 'no-store' },
        },
      );
      if (upstreamResponse.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearSessionCookie(response);
      }
      return response;
    }

    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { message: 'Inventory service is unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
