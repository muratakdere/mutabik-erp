import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';

type RegistrationInput = {
  email: string;
  firstName: string;
  lastName: string;
  organizationName: string;
};

function isAllowedOrigin(request: NextRequest): boolean {
  return (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .includes(request.headers.get('origin') ?? '');
}

function errorResponse(message: unknown, status: number) {
  return NextResponse.json(
    { message: message ?? 'Kayıt oluşturulamadı.' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return errorResponse('Origin is not allowed.', 403);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return errorResponse('Geçerli kayıt bilgileri gönderin.', 400);
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return errorResponse('Geçerli kayıt bilgileri gönderin.', 400);
  }

  const fields = input as Record<string, unknown>;
  const allowedFields = [
    'email',
    'firstName',
    'lastName',
    'organizationName',
  ];
  if (
    Object.keys(fields).length !== allowedFields.length ||
    Object.keys(fields).some((field) => !allowedFields.includes(field)) ||
    allowedFields.some((field) => typeof fields[field] !== 'string')
  ) {
    return errorResponse('Kayıt alanlarını kontrol edin.', 400);
  }

  const data = fields as RegistrationInput;
  const registration: RegistrationInput = {
    email: data.email.trim().toLowerCase(),
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    organizationName: data.organizationName.trim(),
  };

  try {
    const upstream = await fetch(`${apiUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registration),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const body = await upstream.json().catch(() => null) as
      | { message?: string | string[] }
      | Record<string, unknown>
      | null;

    if (!upstream.ok) {
      if (upstream.status === 409) {
        return errorResponse('Bu e-posta adresiyle kayıtlı bir hesap zaten var.', 409);
      }
      const message = body && 'message' in body ? body.message : 'Kayıt oluşturulamadı.';
      return errorResponse(message, upstream.status);
    }
    if (!body) {
      return errorResponse('Kayıt servisi geçersiz yanıt verdi.', 502);
    }

    return NextResponse.json(body, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return errorResponse('Kayıt servisine şu anda ulaşılamıyor.', 503);
  }
}
