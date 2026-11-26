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

export async function GET(request: NextRequest) {
  await connection();
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Tedarikçiler şu anda yüklenemedi.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) {
    return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const upstream = await fetch(`${apiUrl}/suppliers`, {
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
        { message: body?.message ?? 'Tedarikçiler alınamadı.' },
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
    return NextResponse.json({ message: 'Tedarikçi servisine şu anda ulaşılamıyor.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST(request: NextRequest) {
  await connection();
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401 });

  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: 'Geçerli tedarikçi bilgisi gönderin.' }, { status: 400 });
  }
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const allowedFields = ['code', 'name', 'email', 'phone', 'notes'];
  if (Object.keys(input).some((key) => !allowedFields.includes(key)) ||
      !code || code.length > 30 || !name || name.length > 160 || email.length > 160 ||
      (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || phone.length > 40 || notes.length > 1000) {
    return NextResponse.json({ message: 'Tedarikçi kodu, ad veya iletişim alanlarını kontrol edin.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  let session;
  try {
    session = await getAuthenticatedSession(sessionId);
  } catch {
    return NextResponse.json({ message: 'Oturum şu anda doğrulanamadı.' }, { status: 503 });
  }
  if (!session) {
    const response = NextResponse.json({ message: 'Oturum süresi doldu.' }, { status: 401 });
    clearSessionCookie(response);
    return response;
  }
  if (!session.activeOrganizationId) return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409 });

  try {
    const upstream = await fetch(`${apiUrl}/suppliers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code, name, ...(email ? { email } : {}), ...(phone ? { phone } : {}), ...(notes ? { notes } : {}) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'Tedarikçi kaydedilemedi.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearSessionCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Tedarikçi servisine şu anda ulaşılamıyor.' }, { status: 503 });
  }
}
