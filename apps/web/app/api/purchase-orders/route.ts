import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';
const statuses = new Set([
  'DRAFT',
  'APPROVED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
]);

function isAllowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function hasDecimalPlaces(value: number, places: number) {
  const scaled = value * 10 ** places;
  return Math.abs(scaled - Math.round(scaled)) < 1e-8;
}

function isValidNumber(value: unknown, min: number, max: number, decimals: number) {
  return typeof value === 'number' && Number.isFinite(value) &&
    value >= min && value <= max && hasDecimalPlaces(value, decimals);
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

  const page = Number(request.nextUrl.searchParams.get('page') ?? '1');
  const limit = Number(request.nextUrl.searchParams.get('limit') ?? '20');
  const status = request.nextUrl.searchParams.get('status') ?? '';
  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  if (
    !Number.isSafeInteger(page) || page < 1 ||
    !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
    (status !== '' && !statuses.has(status)) || search.length > 100
  ) {
    return NextResponse.json(
      { message: 'Sayfa, limit, durum veya arama değerini kontrol edin.' },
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

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Satın alma siparişleri şu anda yüklenemedi.' },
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
    const url = new URL(`${apiUrl}/purchase-orders`);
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
        { message: body?.message ?? 'Satın alma siparişleri alınamadı.' },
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
    return NextResponse.json(
      { message: 'Satın alma siparişi servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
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
      { message: 'Geçerli satın alma siparişi bilgisi gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const allowedFields = ['supplierId', 'warehouseId', 'items', 'notes'];
  const supplierId = typeof input.supplierId === 'string' ? input.supplierId.trim() : '';
  const warehouseId = typeof input.warehouseId === 'string' ? input.warehouseId.trim() : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const rawItems = input.items;
  if (
    Object.keys(input).some((key) => !allowedFields.includes(key)) ||
    !supplierId || supplierId.length > 200 ||
    !warehouseId || warehouseId.length > 200 ||
    (input.notes !== undefined && typeof input.notes !== 'string') || notes.length > 1000 ||
    !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 100
  ) {
    return NextResponse.json(
      { message: 'Tedarikçi, depo, not ve sipariş kalemlerini kontrol edin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const items: Array<{ productId: string; quantity: number; unitCost: number; taxRate?: number }> = [];
  const productIds = new Set<string>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return NextResponse.json(
        { message: 'Sipariş kalemlerini kontrol edin.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const item = rawItem as Record<string, unknown>;
    const productId = typeof item.productId === 'string' ? item.productId.trim() : '';
    if (
      Object.keys(item).some((key) => !['productId', 'quantity', 'unitCost', 'taxRate'].includes(key)) ||
      !productId || productId.length > 200 || productIds.has(productId) ||
      !isValidNumber(item.quantity, 0.001, 999999999, 3) ||
      !isValidNumber(item.unitCost, 0, 999999999, 2) ||
      (item.taxRate !== undefined && !isValidNumber(item.taxRate, 0, 100, 2))
    ) {
      return NextResponse.json(
        { message: 'Ürün, miktar, alış maliyeti veya vergi oranını kontrol edin. Aynı ürün iki kez eklenemez.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    productIds.add(productId);
    items.push({
      productId,
      quantity: item.quantity as number,
      unitCost: item.unitCost as number,
      ...(item.taxRate === undefined ? {} : { taxRate: item.taxRate as number }),
    });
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
    const upstream = await fetch(`${apiUrl}/purchase-orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        supplierId,
        warehouseId,
        items,
        ...(notes ? { notes } : {}),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      body ?? { message: upstream.ok ? 'Sipariş oluşturuldu.' : 'Sipariş oluşturulamadı.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Satın alma siparişi servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
