import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function isAllowedOrigin(request: NextRequest): boolean {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return allowedOrigins.includes(request.headers.get('origin') ?? '');
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function POST(request: NextRequest) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { message: 'Origin is not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: 'Invalid request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const warehouseId =
    typeof body.warehouseId === 'string' ? body.warehouseId.trim() : '';
  const direction = body.direction;
  const quantity = body.quantity;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

  if (
    !productId ||
    !warehouseId ||
    (direction !== 'INCREASE' && direction !== 'DECREASE') ||
    typeof quantity !== 'number' ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !reason ||
    reason.length > 500
  ) {
    return NextResponse.json(
      { message: 'Product, warehouse, direction, positive quantity and reason are required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Could not verify the session right now.' },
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
      { message: 'Select an organization first.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const upstreamResponse = await fetch(`${apiUrl}/inventory/adjustments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ productId, warehouseId, direction, quantity, reason }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const responseBody = await upstreamResponse.json().catch(() => null);

    if (!upstreamResponse.ok) {
      const response = NextResponse.json(
        { message: responseBody?.message ?? 'Stock adjustment failed.' },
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

    return NextResponse.json(responseBody, {
      status: upstreamResponse.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { message: 'Inventory service is unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
