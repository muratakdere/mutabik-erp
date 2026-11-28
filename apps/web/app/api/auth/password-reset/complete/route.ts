import { deleteAllUserSessions } from '@/lib/session-store';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const headers = { 'Cache-Control': 'no-store' };

function allowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

export async function POST(request: NextRequest) {
  if (!allowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403, headers });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ message: 'Sıfırlama bilgileri geçersiz.' }, { status: 400, headers });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ message: 'Sıfırlama bilgileri geçersiz.' }, { status: 400, headers });
  }

  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).length !== 2 ||
    typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
    typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128
  ) {
    return NextResponse.json({ message: 'Bağlantıyı ve yeni şifreni kontrol et.' }, { status: 400, headers });
  }

  try {
    const upstream = await fetch(`${apiUrl}/auth/password-reset/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: body.token, password: body.password }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const result = await upstream.json().catch(() => null) as { message?: string | string[]; userId?: unknown } | null;
    if (!upstream.ok) {
      return NextResponse.json(
        { message: result?.message ?? 'Bağlantı geçersiz veya süresi dolmuş.' },
        { status: upstream.status, headers },
      );
    }

    if (typeof result?.userId === 'string' && result.userId) {
      try {
        await deleteAllUserSessions(result.userId);
      } catch (error) {
        // The API already revoked refresh tokens and invalidated access tokens.
        console.error('Could not clear Redis sessions after password reset:', error);
      }
    } else {
      console.error('Password reset API did not return a user id for session cleanup.');
    }

    const response = NextResponse.json({ message: 'Şifren güncellendi. Yeniden giriş yapabilirsin.' }, { headers });
    response.cookies.set('mutabik_session', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch {
    return NextResponse.json({ message: 'Hesap servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}
