import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: NextRequest) {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (!allowedOrigins.includes(request.headers.get('origin') ?? '')) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403, headers });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid verification token.' }, { status: 400, headers });
  }
  if (
    !input || typeof input !== 'object' || Array.isArray(input) ||
    Object.keys(input).length !== 1 ||
    typeof (input as { token?: unknown }).token !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test((input as { token: string }).token)
  ) {
    return NextResponse.json({ message: 'Invalid verification token.' }, { status: 400, headers });
  }

  try {
    const upstream = await fetch(`${apiUrl}/auth/registration-details`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null);
    return NextResponse.json(body ?? { message: 'Could not read registration details.' }, {
      status: upstream.status,
      headers,
    });
  } catch {
    return NextResponse.json({ message: 'Registration service is currently unavailable.' }, {
      status: 503,
      headers,
    });
  }
}
