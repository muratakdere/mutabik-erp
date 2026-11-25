import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function clearSessionCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  await connection();

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const search = request.nextUrl.searchParams.get('search')?.trim() ?? '';
  if (search.length > 100) {
    return NextResponse.json(
      { message: 'Product search must be 100 characters or fewer.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json(
      { message: 'Could not load adjustment options right now.' },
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
    const productsUrl = new URL(`${apiUrl}/products`);
    productsUrl.searchParams.set('page', '1');
    productsUrl.searchParams.set('limit', '20');
    productsUrl.searchParams.set('isActive', 'true');
    productsUrl.searchParams.set('sortBy', 'name');
    productsUrl.searchParams.set('sortOrder', 'asc');
    if (search) productsUrl.searchParams.set('search', search);

    const headers = {
      Authorization: `Bearer ${session.accessToken}`,
      'X-Organization-Id': session.activeOrganizationId,
    };
    const [productsResponse, warehousesResponse] = await Promise.all([
      fetch(productsUrl, {
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      }),
      fetch(`${apiUrl}/warehouses`, {
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      }),
    ]);
    const [productsBody, warehousesBody] = await Promise.all([
      productsResponse.json().catch(() => null),
      warehousesResponse.json().catch(() => null),
    ]);

    const failedResponse = [productsResponse, warehousesResponse].find(
      (response) => !response.ok,
    );
    if (failedResponse) {
      const body =
        failedResponse === productsResponse ? productsBody : warehousesBody;
      const response = NextResponse.json(
        { message: body?.message ?? 'Could not load adjustment options.' },
        {
          status: failedResponse.status,
          headers: { 'Cache-Control': 'no-store' },
        },
      );
      if (failedResponse.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearSessionCookie(response);
      }
      return response;
    }

    return NextResponse.json(
      {
        products: productsBody?.data ?? [],
        warehouses: Array.isArray(warehousesBody)
          ? warehousesBody.filter(
              (warehouse: { isActive?: boolean }) => warehouse.isActive,
            )
          : [],
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { message: 'Could not load adjustment options right now.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
