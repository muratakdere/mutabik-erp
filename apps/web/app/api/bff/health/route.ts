import { redis } from '@/lib/redis';
import { connection } from 'next/server';

export async function GET() {
  try {
    await connection();
    await redis.ping();

    return Response.json({
      service: 'mutabik-web-bff',
      status: 'ok',
      dependencies: { redis: 'ok' },
    });
  } catch {
    return Response.json(
      {
        service: 'mutabik-web-bff',
        status: 'unavailable',
        dependencies: { redis: 'unavailable' },
      },
      { status: 503 },
    );
  }
}
