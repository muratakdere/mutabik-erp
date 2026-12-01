import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../common/database/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  getHealth() {
    return {
      status: 'ok',
      service: 'mutabik-api',
    };
  }

  async getReadiness() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        service: 'mutabik-api',
        dependencies: { database: 'unavailable' },
      });
    }

    return {
      status: 'ok',
      service: 'mutabik-api',
      dependencies: { database: 'ok' },
    };
  }
}
