import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const headers = { 'Cache-Control': 'no-store' };
const fields = ['token', 'password', 'firstName', 'lastName', 'organizationName'];

function allowedOrigin(request: NextRequest) {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',').map((origin) => origin.trim()).filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function error(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers });
}

export async function POST(request: NextRequest) {
  if (!allowedOrigin(request)) return error('Origin is not allowed.', 403);

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return error('Invalid account completion data.', 400);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return error('Invalid account completion data.', 400);
  }

  const body = input as Record<string, unknown>;
  if (
    Object.keys(body).length !== fields.length ||
    Object.keys(body).some((key) => !fields.includes(key)) ||
    fields.some((key) => typeof body[key] !== 'string') ||
    typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
    typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128 ||
    typeof body.firstName !== 'string' || body.firstName.trim().length < 2 || body.firstName.trim().length > 80 ||
    typeof body.lastName !== 'string' || body.lastName.trim().length < 2 || body.lastName.trim().length > 80 ||
    typeof body.organizationName !== 'string' || body.organizationName.trim().length < 2 || body.organizationName.trim().length > 120
  ) {
    return error('Check the account details and try again.', 400);
  }

  const registration = {
    token: body.token,
    password: body.password,
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    organizationName: body.organizationName.trim(),
  };
  try {
    const upstream = await fetch(`${apiUrl}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registration),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const responseBody = await upstream.json().catch(() => null);
    return NextResponse.json(responseBody ?? { message: 'Could not complete registration.' }, {
      status: upstream.status,
      headers,
    });
  } catch {
    return error('Registration service is currently unavailable.', 503);
  }
}
