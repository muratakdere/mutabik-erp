import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';
const movementTypes = new Set([
  'PURCHASE_RECEIPT',
  'SALE_SHIPMENT',
  'CUSTOMER_RETURN',
  'SUPPLIER_RETURN',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'ADJUSTMENT',
  'RESERVATION',
  'RESERVATION_RELEASE',
]);

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

function parseDate(value: string | null, endOfDay: boolean): Date | undefined {
  if (!value) return undefined;

  const input = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : value;
  const date = new Date(input);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export async function GET(request: NextRequest) {
  await connection();

  const parameters = request.nextUrl.searchParams;
  const page = Number(parameters.get('page') ?? '1');
  const limit = Number(parameters.get('limit') ?? '20');
  const warehouseId = parameters.get('warehouseId')?.trim() ?? '';
  const type = parameters.get('type') ?? '';
  const fromValue = parameters.get('from');
  const toValue = parameters.get('to');
  const from = parseDate(fromValue, false);
  const to = parseDate(toValue, true);

  if (!Number.isSafeInteger(page) || page < 1) {
    return NextResponse.json(
      { message: 'Page must be a positive integer.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return NextResponse.json(
      { message: 'Limit must be an integer between 1 and 100.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (warehouseId.length > 100 || (type && !movementTypes.has(type))) {
    return NextResponse.json(
      { message: 'Invalid inventory movement filter.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if ((fromValue && !from) || (toValue && !to) || (from && to && from > to)) {
    return NextResponse.json(
      { message: 'Provide a valid date range.' },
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
      { message: 'Could not load inventory movements right now.' },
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
      { message: 'Select an organization to view inventory movements.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const upstreamUrl = new URL(`${apiUrl}/inventory/movements`);
    upstreamUrl.searchParams.set('page', String(page));
    upstreamUrl.searchParams.set('limit', String(limit));
    if (warehouseId) upstreamUrl.searchParams.set('warehouseId', warehouseId);
    if (type) upstreamUrl.searchParams.set('type', type);
    if (from) upstreamUrl.searchParams.set('from', from.toISOString());
    if (to) upstreamUrl.searchParams.set('to', to.toISOString());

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
        { message: body?.message ?? 'Could not load inventory movements.' },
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
