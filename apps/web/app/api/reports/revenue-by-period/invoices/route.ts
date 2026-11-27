import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const allowedQueryParameters = new Set(['from', 'to', 'period', 'groupBy', 'page', 'limit']);

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

function badQuery(message: string) {
  return NextResponse.json({ message }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: NextRequest) {
  await connection();

  const searchParams = request.nextUrl.searchParams;
  if ([...searchParams.keys()].some((key) => !allowedQueryParameters.has(key))) {
    return badQuery('Only from, to, period, groupBy, page, and limit query parameters are allowed.');
  }

  for (const required of ['from', 'to', 'period']) {
    const values = searchParams.getAll(required);
    if (values.length !== 1 || !values[0].trim()) {
      return badQuery(`${required} must be provided exactly once.`);
    }
  }
  for (const optional of ['groupBy', 'page', 'limit']) {
    if (searchParams.getAll(optional).length > 1) {
      return badQuery(`${optional} may only be provided once.`);
    }
  }
  const groupBy = searchParams.get('groupBy');
  if (groupBy !== null && !['day', 'month'].includes(groupBy)) {
    return badQuery('groupBy must be day or month.');
  }
  const page = searchParams.get('page');
  const limit = searchParams.get('limit');
  if ((page !== null && !/^[1-9]\d*$/.test(page)) || (limit !== null && !/^[1-9]\d*$/.test(limit))) {
    return badQuery('page and limit must be positive integers.');
  }
  if (limit !== null && Number(limit) > 100) {
    return badQuery('limit cannot exceed 100.');
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Authentication is required.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'The report is temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'The session has expired.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Select an organization first.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const upstreamUrl = new URL(`${apiUrl}/reports/revenue-by-period/invoices`);
    for (const parameter of allowedQueryParameters) {
      const value = searchParams.get(parameter);
      if (value !== null) upstreamUrl.searchParams.set(parameter, value);
    }
    const upstream = await fetch(upstreamUrl, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'The report response could not be read.' }, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'The report service is temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
