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

function clearCookie(response: NextResponse) {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

async function proxyProduct(
  request: NextRequest,
  id: string,
  method: 'GET' | 'PATCH',
) {
  await connection();
  if (method === 'PATCH' && !isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403 });
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401 });

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503 });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401 });
    clearCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409 });
  }

  let body: Record<string, unknown> | undefined;
  if (method === 'PATCH') {
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ message: 'Geçerli ürün bilgisi gönderin.' }, { status: 400 });
    }
    const allowed = ['sku', 'name', 'description', 'category', 'unit', 'purchasePrice', 'salePrice', 'reorderPoint', 'taxRate', 'isActive'];
    if (Object.keys(body).some((key) => !allowed.includes(key)) || Object.keys(body).length === 0) {
      return NextResponse.json({ message: 'Güncellenecek alanları kontrol edin.' }, { status: 400 });
    }
  }

  try {
    const response = await fetch(`${apiUrl}/products/${encodeURIComponent(id)}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const result = NextResponse.json(
        { message: data?.message ?? 'Ürün işlemi tamamlanamadı.' },
        { status: response.status, headers: { 'Cache-Control': 'no-store' } },
      );
      if (response.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearCookie(result);
      }
      return result;
    }
    return NextResponse.json(data, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Ürün servisine şu anda ulaşılamıyor.' }, { status: 503 });
  }
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  return proxyProduct(request, id, 'GET');
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  return proxyProduct(request, id, 'PATCH');
}
