import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteAllUserSessions, deleteSession } from '@/lib/session-store';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const headers = { 'Cache-Control': 'no-store' };

function allowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function clearSessionCookie(response: NextResponse) {
  response.cookies.set('mutabik_session', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function POST(request: NextRequest) {
  if (!allowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403, headers });
  }

  const sessionId = request.cookies.get('mutabik_session')?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Oturum bulunamadı.' }, { status: 401, headers });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ message: 'Şifre bilgileri geçersiz.' }, { status: 400, headers });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ message: 'Şifre bilgileri geçersiz.' }, { status: 400, headers });
  }
  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).length !== 2 ||
    typeof body.currentPassword !== 'string' || body.currentPassword.length < 8 || body.currentPassword.length > 128 ||
    typeof body.newPassword !== 'string' || body.newPassword.length < 8 || body.newPassword.length > 128
  ) {
    return NextResponse.json({ message: 'Şifreler 8 ile 128 karakter arasında olmalı.' }, { status: 400, headers });
  }

  try {
    const session = await getAuthenticatedSession(sessionId);
    if (!session) {
      const response = NextResponse.json({ message: 'Oturumun süresi doldu.' }, { status: 401, headers });
      clearSessionCookie(response);
      return response;
    }

    const upstream = await fetch(`${apiUrl}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      },
      body: JSON.stringify({ currentPassword: body.currentPassword, newPassword: body.newPassword }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!upstream.ok) {
      const result = await upstream.json().catch(() => null) as { message?: string | string[] } | null;
      const message = result?.message === 'Current password is incorrect.'
        ? 'Mevcut şifre yanlış.'
        : result?.message === 'New password must be different.'
          ? 'Yeni şifre mevcut şifreden farklı olmalı.'
          : result?.message ?? 'Şifre değiştirilemedi.';
      const response = NextResponse.json({ message }, { status: upstream.status, headers });
      if (upstream.status === 401) {
        await deleteSession(sessionId, session.userId);
        clearSessionCookie(response);
      }
      return response;
    }

    try {
      await deleteAllUserSessions(session.userId);
    } catch (error) {
      // NestJS already revoked refresh tokens and incremented authVersion.
      console.error('Could not clear Redis sessions after password change:', error);
    }
    const response = NextResponse.json({ message: 'Şifren değiştirildi. Yeniden giriş yap.' }, { headers });
    clearSessionCookie(response);
    return response;
  } catch {
    return NextResponse.json({ message: 'Hesap servisine şu anda ulaşılamıyor.' }, { status: 503, headers });
  }
}
