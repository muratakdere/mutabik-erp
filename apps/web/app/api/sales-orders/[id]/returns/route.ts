import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';

function isAllowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const pageText = request.nextUrl.searchParams.get('page') ?? '1';
  const page = Number(pageText);
  if (!id.trim() || id.length > 200 || !/^[1-9]\d*$/.test(pageText) || !Number.isSafeInteger(page) || page > 100000) {
    return NextResponse.json({ message: 'Sipariş kimliğini ve sayfa numarasını kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });

  try {
    const upstream = await fetch(`${apiUrl}/sales-orders/${encodeURIComponent(id)}/returns?page=${page}`, {
      headers: { Authorization: `Bearer ${session.accessToken}`, 'X-Organization-Id': session.activeOrganizationId },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'İade geçmişi alınamadı.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'İade geçmişine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  const { id } = await context.params;
  if (!id.trim() || id.length > 200) {
    return NextResponse.json({ message: 'Geçerli bir satış siparişi kimliği gönderin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ message: 'Geçerli bir iade bilgisi gönderin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!payload || typeof payload !== 'object' || !('items' in payload) || !Array.isArray(payload.items) || payload.items.length === 0 || payload.items.length > 100) {
    return NextResponse.json({ message: 'İade edilecek en az bir ürün seçin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const validItems = payload.items.every((item) =>
    item && typeof item === 'object' && 'productId' in item && typeof item.productId === 'string' &&
    'quantity' in item && typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0,
  );
  const reason = 'reason' in payload ? payload.reason : undefined;
  if (!validItems || (reason !== undefined && typeof reason !== 'string') || (typeof reason === 'string' && reason.length > 500)) {
    return NextResponse.json({ message: 'Ürün miktarlarını veya iade nedenini kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });

  try {
    const upstream = await fetch(`${apiUrl}/sales-orders/${encodeURIComponent(id)}/returns`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: upstream.ok ? 'Müşteri iadesi kaydedildi.' : 'Müşteri iadesi kaydedilemedi.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'İade servisine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
