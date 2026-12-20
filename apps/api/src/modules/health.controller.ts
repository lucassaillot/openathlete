import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { getAppRole } from 'src/common/utils/app-role.util';

import { PrismaService } from './prisma/services/prisma.service';
import { QueueService } from './queue/queue.service';

const READY_TIMEOUT_MS = 2000;

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(
        () =>
          reject(new Error(`${label} timed out after ${READY_TIMEOUT_MS}ms`)),
        READY_TIMEOUT_MS,
      ).unref(),
    ),
  ]);
}

@ApiTags('App')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Liveness probe',
    description:
      'Answers immediately with no I/O. Use it for reverse-proxy and container healthchecks: it only fails if the process is down or its event loop is blocked.',
  })
  @ApiResponse({ status: 200, description: 'Process is alive' })
  health() {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness probe',
    description:
      'Checks PostgreSQL (SELECT 1) and Redis (PING), each with a 2 s timeout. Returns 503 if a dependency is unavailable.',
  })
  @ApiResponse({ status: 200, description: 'Dependencies reachable' })
  @ApiResponse({ status: 503, description: 'A dependency is unavailable' })
  async ready() {
    const [database, redis] = await Promise.allSettled([
      withTimeout(this.prisma.$queryRaw`SELECT 1`, 'database'),
      withTimeout(this.queueService.pingRedis(), 'redis'),
    ]);

    const checks = {
      database: database.status === 'fulfilled' ? 'ok' : 'error',
      redis: redis.status === 'fulfilled' ? 'ok' : 'error',
    };
    const body = { status: 'ok', role: getAppRole(), checks };

    if (checks.database !== 'ok' || checks.redis !== 'ok') {
      throw new ServiceUnavailableException({ ...body, status: 'error' });
    }
    return body;
  }
}
