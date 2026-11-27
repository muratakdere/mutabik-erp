import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const allowedQueryParameters = new Set(['from', 'to', 'groupBy']);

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
    return badQuery('Yalnızca from, to ve groupBy parametreleri kullanılabilir.');
  }

  const fromValues = searchParams.getAll('from');
  const toValues = searchParams.getAll('to');
  const groupByValues = searchParams.getAll('groupBy');
  if (fromValues.length !== 1 || !fromValues[0].trim() || toValues.length !== 1 || !toValues[0].trim()) {
    return badQuery('from ve to tarihleri birer kez gönderilmelidir.');
  }
  if (groupByValues.length > 1 || (groupByValues.length === 1 && !['day', 'month'].includes(groupByValues[0]))) {
    return badQuery('groupBy değeri day veya month olmalıdır.');
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Rapor şu anda yüklenemiyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const upstreamUrl = new URL(`${apiUrl}/reports/revenue-by-period`);
    for (const parameter of ['from', 'to', 'groupBy']) {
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
    const response = NextResponse.json(body ?? { message: 'Rapor yanıtı okunamadı.' }, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Rapor servisine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
