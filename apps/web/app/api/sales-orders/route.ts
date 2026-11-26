import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';
const statuses = new Set(['DRAFT', 'CONFIRMED', 'SHIPPED', 'INVOICED', 'CANCELLED']);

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

export async function GET(request: NextRequest) {
  await connection();
  const pageValue = request.nextUrl.searchParams.get('page') ?? '1';
  const limitValue = request.nextUrl.searchParams.get('limit') ?? '20';
  const page = Number(pageValue);
  const limit = Number(limitValue);
  const status = request.nextUrl.searchParams.get('status') ?? '';
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      (status !== '' && !statuses.has(status)) || search.length > 100) {
    return NextResponse.json({ message: 'Sayfa, limit, durum veya arama değerini kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Satış siparişleri şu anda yüklenemedi.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });

  try {
    const url = new URL(`${apiUrl}/sales-orders`);
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(limit));
    if (status) url.searchParams.set('status', status);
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
        { message: body?.message ?? 'Satış siparişleri alınamadı.' },
        { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
      );
      if (upstream.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearSessionCookie(response);
      }
      return response;
    }
    return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Satış siparişi servisine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

function isValidQuantity(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.001 || value > 999999999) {
    return false;
  }
  const scaled = value * 1000;
  return Math.abs(scaled - Math.round(scaled)) < 1e-8;
}

export async function POST(request: NextRequest) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { message: 'Origin is not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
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
      { message: 'Geçerli satış siparişi bilgisi gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const customerId = typeof input.customerId === 'string' ? input.customerId.trim() : '';
  const warehouseId = typeof input.warehouseId === 'string' ? input.warehouseId.trim() : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const rawItems = input.items;
  if (
    Object.keys(input).some((key) => !['customerId', 'warehouseId', 'items', 'notes'].includes(key)) ||
    !customerId || customerId.length > 200 || !warehouseId || warehouseId.length > 200 ||
    (input.notes !== undefined && typeof input.notes !== 'string') || notes.length > 1000 ||
    !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100
  ) {
    return NextResponse.json(
      { message: 'Müşteri, depo, sipariş kalemleri veya not alanını kontrol edin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const items: Array<{ productId: string; quantity: number }> = [];
  const productIds = new Set<string>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return NextResponse.json(
        { message: 'Satış siparişi ürün kalemlerini kontrol edin.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const item = rawItem as Record<string, unknown>;
    const productId = typeof item.productId === 'string' ? item.productId.trim() : '';
    if (
      Object.keys(item).some((key) => !['productId', 'quantity'].includes(key)) ||
      !productId || productId.length > 200 || productIds.has(productId) ||
      !isValidQuantity(item.quantity)
    ) {
      return NextResponse.json(
        { message: 'Her ürün için geçerli ve tekrarsız ürün kimliği ile en fazla 3 basamaklı miktar girin.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    productIds.add(productId);
    items.push({ productId, quantity: item.quantity as number });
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
    const upstream = await fetch(`${apiUrl}/sales-orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customerId, warehouseId, items, ...(notes ? { notes } : {}) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      body ?? { message: upstream.ok ? 'Satış siparişi taslağı oluşturuldu.' : 'Satış siparişi oluşturulamadı.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Satış siparişi servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
