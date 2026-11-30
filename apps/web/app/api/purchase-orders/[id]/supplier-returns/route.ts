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
    const upstream = await fetch(`${apiUrl}/purchase-orders/${encodeURIComponent(id)}/supplier-returns?page=${page}`, {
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
    return NextResponse.json({ message: 'Geçerli bir satın alma siparişi kimliği gönderin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: 'Geçerli bir tedarikçi iadesi gönderin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const rawItems = input.items;
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (
    Object.keys(input).some((key) => !['items', 'reason'].includes(key)) ||
    (input.reason !== undefined && typeof input.reason !== 'string') || reason.length > 500 ||
    !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100
  ) {
    return NextResponse.json({ message: 'İade kalemlerini ve nedenini kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const items: Array<{ purchaseOrderItemId: string; quantity: number }> = [];
  const itemIds = new Set<string>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return NextResponse.json({ message: 'İade kalemlerini kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    const item = rawItem as Record<string, unknown>;
    const purchaseOrderItemId = typeof item.purchaseOrderItemId === 'string' ? item.purchaseOrderItemId.trim() : '';
    const quantity = item.quantity;
    if (
      Object.keys(item).some((key) => !['purchaseOrderItemId', 'quantity'].includes(key)) ||
      !purchaseOrderItemId || purchaseOrderItemId.length > 200 || itemIds.has(purchaseOrderItemId) ||
      typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 || quantity > 999999999 ||
      Number(quantity.toFixed(3)) !== quantity
    ) {
      return NextResponse.json({ message: 'Kalem kimliklerini ve iade miktarlarını kontrol edin; aynı kalem iki kez eklenemez.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
    itemIds.add(purchaseOrderItemId);
    items.push({ purchaseOrderItemId, quantity });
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
    const upstream = await fetch(`${apiUrl}/purchase-orders/${encodeURIComponent(id)}/supplier-returns`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ items, ...(reason ? { reason } : {}) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: upstream.ok ? 'Tedarikçi iadesi kaydedildi.' : 'Tedarikçi iadesi kaydedilemedi.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Tedarikçi iade servisine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
