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

  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ message: 'Geçerli tedarikçi bilgisi gönderin.' }, { status: 400 });
  }
  const allowedFields = ['code', 'name', 'email', 'phone', 'notes', 'status'];
  const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : input.code;
  const name = typeof input.name === 'string' ? input.name.trim() : input.name;
  const email = typeof input.email === 'string' ? input.email.trim() : input.email;
  const phone = typeof input.phone === 'string' ? input.phone.trim() : input.phone;
  const notes = typeof input.notes === 'string' ? input.notes.trim() : input.notes;
  if (!Object.keys(input).length || Object.keys(input).some((key) => !allowedFields.includes(key)) ||
      (code !== undefined && (typeof code !== 'string' || !code || code.length > 30)) ||
      (name !== undefined && (typeof name !== 'string' || !name || name.length > 160)) ||
      (email !== undefined && email !== null && (typeof email !== 'string' || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
      (phone !== undefined && phone !== null && (typeof phone !== 'string' || phone.length > 40)) ||
      (notes !== undefined && notes !== null && (typeof notes !== 'string' || notes.length > 1000)) ||
      (input.status !== undefined && input.status !== 'ACTIVE' && input.status !== 'INACTIVE')) {
    return NextResponse.json({ message: 'Tedarikçi alanlarını kontrol edin.' }, { status: 400 });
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
    const body = Object.fromEntries(Object.entries({ code, name, email, phone, notes, status: input.status }).filter(([, value]) => value !== undefined));
    const upstream = await fetch(`${apiUrl}/suppliers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': session.activeOrganizationId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const data = await upstream.json().catch(() => null);
    const response = NextResponse.json(data ?? { message: 'Tedarikçi güncellenemedi.' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    if (upstream.status === 401) {
      await deleteSession(sessionId, session.userId);
      clearCookie(response);
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Tedarikçi servisine şu anda ulaşılamıyor.' }, { status: 503 });
  }
}
