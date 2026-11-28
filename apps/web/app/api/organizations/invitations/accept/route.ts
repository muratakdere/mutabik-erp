import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';
const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  await connection();
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'İsteğin kaynağına izin verilmiyor.' }, { status: 403, headers });
  }

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 1 ||
      typeof (input as { token?: unknown }).token !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test((input as { token: string }).token)) {
    return NextResponse.json({ message: 'Davet bağlantısı geçersiz.' }, { status: 400, headers });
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

  try {
    const upstream = await fetch(`${apiUrl}/organizations/invitations/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'Davet kabul edilemedi.' }, {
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
