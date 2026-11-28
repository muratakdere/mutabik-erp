import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';
const headers = { 'Cache-Control': 'no-store' };
const roles = [
  'OWNER', 'ADMIN', 'SALES_MANAGER', 'SALES_REP', 'PURCHASE_MANAGER',
  'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'VIEWER',
];

export async function GET(request: NextRequest) {
  await connection();
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Önce giriş yapmalısın.' }, { status: 401, headers });
  }
  const pageText = request.nextUrl.searchParams.get('page') ?? '1';
  const page = Number(pageText);
  if (!Number.isSafeInteger(page) || page < 1) {
    return NextResponse.json({ message: 'Sayfa numarası geçersiz.' }, { status: 400, headers });
  }
  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503, headers });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers });
    response.cookies.set(cookieName, '', {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/', maxAge: 0,
    });
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçmelisin.' }, { status: 409, headers });
  }
  try {
    const upstream = await fetch(`${apiUrl}/organizations/invitations?page=${page}&limit=20`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'Davetler alınamadı.' }, {
      status: upstream.status, headers,
    });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId).catch(() => undefined);
      response.cookies.set(cookieName, '', {
        httpOnly: true, secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', path: '/', maxAge: 0,
      });
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Davet servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}

export async function POST(request: NextRequest) {
  await connection();
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'İsteğin kaynağına izin verilmiyor.' }, { status: 403, headers });
  }

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 2 ||
      typeof (input as { email?: unknown }).email !== 'string' ||
      typeof (input as { role?: unknown }).role !== 'string') {
    return NextResponse.json({ message: 'E-posta ve rol gerekli.' }, { status: 400, headers });
  }
  const body = input as { email: string; role: string };
  const email = body.email.trim().toLowerCase();
  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !roles.includes(body.role)) {
    return NextResponse.json({ message: 'E-posta veya rol geçersiz.' }, { status: 400, headers });
  }

  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Önce giriş yapmalısın.' }, { status: 401, headers });
  }
  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503, headers });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers });
    response.cookies.set(cookieName, '', {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/', maxAge: 0,
    });
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçmelisin.' }, { status: 409, headers });
  }

  try {
    const upstream = await fetch(`${apiUrl}/organizations/invitations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, role: body.role }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    const responseBody = await upstream.json().catch(() => null);
    const response = NextResponse.json(responseBody ?? { message: 'Davet gönderilemedi.' }, {
      status: upstream.status, headers,
    });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId).catch(() => undefined);
      response.cookies.set(cookieName, '', {
        httpOnly: true, secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', path: '/', maxAge: 0,
      });
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Davet servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}
