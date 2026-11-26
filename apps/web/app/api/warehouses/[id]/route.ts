import { getAuthenticatedSession } from '@/lib/authenticated-session';
import { deleteSession } from '@/lib/session-store';
import { connection, NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const cookieName = 'mutabik_session';

function clearCookie(response: NextResponse) {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  await connection();
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001').split(',').map((origin) => origin.trim());
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403 });
  }
  const sessionId = request.cookies.get(cookieName)?.value;
  if (!sessionId) return NextResponse.json({ message: 'Giriş yapmanız gerekiyor.' }, { status: 401 });

  let data: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    data = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: 'Geçerli depo bilgisi gönderin.' }, { status: 400 });
  }
  const allowedFields = ['code', 'name', 'description', 'isActive'];
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : data.code;
  const name = typeof data.name === 'string' ? data.name.trim() : data.name;
  const description = typeof data.description === 'string' ? data.description.trim() : data.description;
  if (Object.keys(data).length === 0 || Object.keys(data).some((key) => !allowedFields.includes(key)) ||
      (code !== undefined && (typeof code !== 'string' || !code || code.length > 30)) ||
      (name !== undefined && (typeof name !== 'string' || !name || name.length > 160)) ||
      (description !== undefined && (typeof description !== 'string' || description.length > 1000)) ||
      (data.isActive !== undefined && typeof data.isActive !== 'boolean')) {
    return NextResponse.json({ message: 'Depo alanlarını kontrol edin.' }, { status: 400 });
  }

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
  if (!session.activeOrganizationId) return NextResponse.json({ message: 'Önce bir şirket seçin.' }, { status: 409 });

  try {
    const { id } = await context.params;
    const upstream = await fetch(`${apiUrl}/warehouses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(code !== undefined ? { code } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    const response = NextResponse.json(body ?? { message: 'Depo güncellenemedi.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Depo servisine şu anda ulaşılamıyor.' }, { status: 503 });
  }
}
