import { getSession, updateActiveOrganization } from '@/lib/session-store';
import { connection } from 'next/server';
import { NextRequest, NextResponse } from 'next/server';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000/api';
const sessionCookieName = 'mutabik_session';

function isAllowedOrigin(request: NextRequest): boolean {
  const allowedOrigins = (process.env.BFF_ALLOWED_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return allowedOrigins.includes(request.headers.get('origin') ?? '');
}

export async function POST(request: NextRequest) {
  await connection();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: 'Origin is not allowed.' }, { status: 403 });
  }

  const sessionId = request.cookies.get(sessionCookieName)?.value;
  if (!sessionId) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  let body: { organizationId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body.' }, { status: 400 });
  }

  if (typeof body.organizationId !== 'string' || !body.organizationId.trim()) {
    return NextResponse.json(
      { message: 'Organization ID is required.' },
      { status: 400 },
    );
  }

  try {
    const session = await getSession(sessionId);
    if (!session) {
      return NextResponse.json({ message: 'Session expired.' }, { status: 401 });
    }

    const organizationResponse = await fetch(`${apiUrl}/organizations/context`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'X-Organization-Id': body.organizationId.trim(),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });

    if (!organizationResponse.ok) {
      return NextResponse.json(
        { message: 'You do not have access to this organization.' },
        { status: organizationResponse.status },
      );
    }

    const organization = (await organizationResponse.json()) as {
      id: string;
      name: string;
      slug: string;
      role: string;
    };
    const updated = await updateActiveOrganization(
      sessionId,
      session,
      organization.id,
    );

    if (!updated) {
      return NextResponse.json({ message: 'Session expired.' }, { status: 401 });
    }

    return NextResponse.json(
      { organization },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { message: 'Could not select the organization right now.' },
      { status: 503 },
    );
  }
}
