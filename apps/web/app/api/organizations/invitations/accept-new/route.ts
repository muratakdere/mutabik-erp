import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const headers = { 'Cache-Control': 'no-store' };
const fields = ['token', 'firstName', 'lastName', 'password'];

export async function POST(request: NextRequest) {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'İsteğin kaynağına izin verilmiyor.' }, { status: 403, headers });
  }

  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ message: 'Hesap bilgilerini kontrol et.' }, { status: 400, headers });
  }
  const body = input as Record<string, unknown>;
  if (Object.keys(body).length !== fields.length ||
      Object.keys(body).some((key) => !fields.includes(key)) ||
      typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
      typeof body.firstName !== 'string' || body.firstName.trim().length < 2 || body.firstName.trim().length > 80 ||
      typeof body.lastName !== 'string' || body.lastName.trim().length < 2 || body.lastName.trim().length > 80 ||
      typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    return NextResponse.json({ message: 'Hesap bilgilerini kontrol et.' }, { status: 400, headers });
  }

  try {
    const upstream = await fetch(`${apiUrl}/organizations/invitations/accept-new`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: body.token,
        firstName: body.firstName.trim(),
        lastName: body.lastName.trim(),
        password: body.password,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    const response = await upstream.json().catch(() => null);
    return NextResponse.json(response ?? { message: 'Davet kabul edilemedi.' }, {
      status: upstream.status, headers,
    });
  } catch {
    return NextResponse.json({ message: 'Davet servisine ulaşılamıyor.' }, { status: 503, headers });
  }
}
