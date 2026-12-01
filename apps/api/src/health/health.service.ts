import {
  Inject,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../common/database/prisma.service';

export const HEALTH_REDIS = Symbol('HEALTH_REDIS');

@Injectable()
export class HealthService implements OnModuleDestroy {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(HEALTH_REDIS) private readonly redis: Redis,
  ) {}

  onModuleDestroy() {
    this.redis.disconnect();
  }

  getHealth() {
    return {
      status: 'ok',
      service: 'mutabik-api',
    };
  }

  async getReadiness() {
    const [database, redis] = await Promise.allSettled([
      this.prisma.$queryRaw`SELECT 1`,
      this.redis.ping(),
    ]);
    const dependencies = {
      database: database.status === 'fulfilled' ? 'ok' : 'unavailable',
      redis: redis.status === 'fulfilled' ? 'ok' : 'unavailable',
    };

    if (database.status === 'rejected' || redis.status === 'rejected') {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        service: 'mutabik-api',
        dependencies,
      });
    }

    return {
      status: 'ok',
      service: 'mutabik-api',
      dependencies,
    };
  }
}
