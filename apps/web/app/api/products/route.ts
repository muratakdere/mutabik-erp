import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

export async function GET(request: NextRequest) {
  await connection();

  const page = Number(request.nextUrl.searchParams.get('page') ?? '1');
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  if (!Number.isSafeInteger(page) || page < 1 || search.length > 100) {
    return NextResponse.json(
      { message: 'Geçerli bir sayfa ve en fazla 100 karakterlik arama girin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Giriş yapmanız gerekiyor.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Oturum şu anda doğrulanamadı.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!session) {
    const response = NextResponse.json(
      { message: 'Oturum süresi doldu.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
    response.cookies.set(sessionCookieName, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  }

  if (!session.activeOrganizationId) {
    return NextResponse.json(
      { message: 'Önce bir şirket seçin.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const url = new URL(`${apiUrl}/products`);
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', '20');
    if (search) url.searchParams.set('search', search);

    const upstream = await fetch(url, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      const response = NextResponse.json(
        { message: body?.message ?? 'Ürünler alınamadı.' },
        { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
      );
      if (upstream.status === 401) {
        await deleteSession(sessionId, session.userId);
        response.cookies.set(sessionCookieName, '', {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: 0,
        });
      }
      return response;
    }

    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json(
      { message: 'Ürün servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
