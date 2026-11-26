import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';

function isAllowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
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

function isValidQuantity(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.001 || value > 999999999) {
    return false;
  }
  const scaled = value * 1000;
  return Math.abs(scaled - Math.round(scaled)) < 1e-8;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { message: 'Origin is not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { id } = await context.params;
  if (!id.trim() || id.length > 200) {
    return NextResponse.json(
      { message: 'Geçerli bir sipariş kimliği gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Giriş yapmanız gerekiyor.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: 'Geçerli mal kabul bilgisi gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const rawItems = input.items;
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  if (
    Object.keys(input).some((key) => !['items', 'notes'].includes(key)) ||
    (input.notes !== undefined && typeof input.notes !== 'string') || notes.length > 1000 ||
    !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100
  ) {
    return NextResponse.json(
      { message: 'Mal kabul kalemlerini ve not alanını kontrol edin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const items: Array<{ purchaseOrderItemId: string; quantity: number }> = [];
  const itemIds = new Set<string>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return NextResponse.json(
        { message: 'Mal kabul kalemlerini kontrol edin.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const item = rawItem as Record<string, unknown>;
    const purchaseOrderItemId = typeof item.purchaseOrderItemId === 'string'
      ? item.purchaseOrderItemId.trim()
      : '';
    if (
      Object.keys(item).some((key) => !['purchaseOrderItemId', 'quantity'].includes(key)) ||
      !purchaseOrderItemId || purchaseOrderItemId.length > 200 ||
      itemIds.has(purchaseOrderItemId) || !isValidQuantity(item.quantity)
    ) {
      return NextResponse.json(
        { message: 'Kalem kimliği ve teslim alınan miktarı kontrol edin; aynı kalem iki kez eklenemez.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    itemIds.add(purchaseOrderItemId);
    items.push({ purchaseOrderItemId, quantity: item.quantity as number });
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
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json(
      { message: 'Önce bir şirket seçin.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const upstream = await fetch(
      `${apiUrl}/purchase-orders/${encodeURIComponent(id)}/receipts`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'X-Organization-Id': session.activeOrganizationId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ items, ...(notes ? { notes } : {}) }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      body ?? { message: upstream.ok ? 'Mal kabul kaydedildi.' : 'Mal kabul kaydedilemedi.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Mal kabul servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
