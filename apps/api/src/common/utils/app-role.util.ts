import { Logger } from '@nestjs/common';

/**
 * Process role, read from APP_ROLE:
 * - `api`    (default): HTTP only. Produces queue jobs, never consumes them.
 * - `worker`: consumes the BullMQ queues and runs the activity pipeline
 *             listeners. Must run in its own container.
 * - `all`:    both in one process (local development only).
 *
 * In `worker` and `all`, the ENABLE_* flags still select which queues are
 * consumed. In `api` they are ignored, so a misconfigured .env can no longer
 * make the HTTP process run CPU-heavy jobs and block its event loop.
 *
 * process.env is read directly because module metadata is evaluated before
 * ConfigService exists. Values are validated by ApiEnvSchema.
 */
export type AppRole = 'api' | 'worker' | 'all';

export function getAppRole(): AppRole {
  const role = process.env.APP_ROLE;
  return role === 'worker' || role === 'all' ? role : 'api';
}

export function runsQueueWorkers(): boolean {
  return getAppRole() !== 'api';
}

function flag(name: string): boolean {
  return runsQueueWorkers() && process.env[name] === 'true';
}

export const workerFlags = {
  get activityImport() {
    return flag('ENABLE_ACTIVITY_IMPORT');
  },
  get activityProcessing() {
    return flag('ENABLE_ACTIVITY_PROCESSING');
  },
  get trainingLoadEstimation() {
    return flag('ENABLE_TRAINING_LOAD_ESTIMATION');
  },
};

let warned = false;
export function warnIgnoredWorkerFlags(): void {
  if (warned || runsQueueWorkers()) return;
  warned = true;
  const ignored = [
    'ENABLE_ACTIVITY_IMPORT',
    'ENABLE_ACTIVITY_PROCESSING',
    'ENABLE_TRAINING_LOAD_ESTIMATION',
  ].filter((name) => process.env[name] === 'true');
  if (ignored.length > 0) {
    new Logger('AppRole').warn(
      `APP_ROLE=api: ignoring ${ignored.join(', ')}. Jobs are only enqueued; run a separate container with APP_ROLE=worker to process them.`,
    );
  }
}
