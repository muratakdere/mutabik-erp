import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const allowedQueryParameters = new Set(['page', 'limit', 'warehouseId']);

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
    return badQuery('Yalnızca page, limit ve warehouseId parametreleri kullanılabilir.');
  }
  for (const parameter of allowedQueryParameters) {
    if (searchParams.getAll(parameter).length > 1) {
      return badQuery(`${parameter} parametresi en fazla bir kez gönderilebilir.`);
    }
  }
  const page = searchParams.get('page');
  const limit = searchParams.get('limit');
  if (page !== null && !/^[1-9]\d*$/.test(page)) {
    return badQuery('page pozitif bir tam sayı olmalıdır.');
  }
  if (limit !== null && (!/^[1-9]\d*$/.test(limit) || Number(limit) > 100)) {
    return badQuery('limit 1 ile 100 arasında bir tam sayı olmalıdır.');
  }
  const warehouseId = searchParams.get('warehouseId');
  if (warehouseId !== null && (!warehouseId.trim() || warehouseId.length > 100)) {
    return badQuery('warehouseId geçerli bir depo kimliği olmalıdır.');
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
    const upstreamUrl = new URL(`${apiUrl}/reports/inventory-valuation`);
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
