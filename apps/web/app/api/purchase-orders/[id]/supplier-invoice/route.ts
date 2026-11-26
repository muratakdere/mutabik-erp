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
      { message: 'Geçerli fatura bilgisi gönderin.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const supplierInvoiceNumber = typeof input.supplierInvoiceNumber === 'string'
    ? input.supplierInvoiceNumber.trim()
    : undefined;
  if (
    Object.keys(input).some((key) => key !== 'supplierInvoiceNumber') ||
    (input.supplierInvoiceNumber !== undefined &&
      (typeof input.supplierInvoiceNumber !== 'string' || supplierInvoiceNumber!.length < 1 || supplierInvoiceNumber!.length > 80))
  ) {
    return NextResponse.json(
      { message: 'Tedarikçi fatura numarası boş olamaz ve en fazla 80 karakter olabilir.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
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
      `${apiUrl}/purchase-orders/${encodeURIComponent(id)}/supplier-invoice`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'X-Organization-Id': session.activeOrganizationId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(supplierInvoiceNumber ? { supplierInvoiceNumber } : {}),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(
      body ?? { message: upstream.ok ? 'Tedarikçi faturası oluşturuldu.' : 'Tedarikçi faturası oluşturulamadı.' },
      { status: upstream.status, headers: { 'Cache-Control': 'no-store' } },
    );
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Tedarikçi faturası servisine şu anda ulaşılamıyor.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
