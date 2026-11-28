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
    return NextResponse.json({ message: 'Geçerli bir e-posta adresi girin.' }, { status: 400, headers });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1 || typeof (input as { email?: unknown }).email !== 'string') {
    return NextResponse.json({ message: 'Geçerli bir e-posta adresi girin.' }, { status: 400, headers });
  }

  const email = (input as { email: string }).email.trim().toLowerCase();
  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ message: 'Geçerli bir e-posta adresi girin.' }, { status: 400, headers });
  }

  try {
    const upstream = await fetch(`${apiUrl}/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null) as { message?: string } | null;
    return NextResponse.json(
      { message: body?.message ?? 'İstek tamamlanamadı.' },
      { status: upstream.status, headers },
    );
  } catch {
    return NextResponse.json({ message: 'Hesap servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}
