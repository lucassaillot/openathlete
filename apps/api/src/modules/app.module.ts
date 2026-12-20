import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';

import { ApiEnvSchema } from '@openathlete/shared';

import { workerFlags } from 'src/common/utils/app-role.util';
import {
  ActivityFeedbackExtractionListener,
  ActivityFeedbackListener,
  ActivityPushNotificationListener,
  NotificationListener,
  TrainingLoadListener,
  WorkoutSyncListener,
} from 'src/listeners';

import { AdminModule } from './admin/admin.module';
import { AgentModule } from './agent/agent.module';
import { AppController } from './app.controller';
import { AuthModule } from './auth';
import { CalendarModule } from './calendar/calendar.module';
import { CoreModule } from './core';
import { HealthController } from './health.controller';
import { MessagesModule } from './messages/messages.module';
import { NotificationModule } from './notification';
import { PrismaService } from './prisma/services/prisma.service';
import { ProvidersSyncModule } from './providers-sync/providers-sync.module';
import { QueueModule } from './queue';
import { SeoPlanModule } from './seo/seo-plan.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => {
        const result = ApiEnvSchema.safeParse(config);
        if (!result.success) {
          const errors = result.error.errors.map((err) => {
            const path = err.path.join('.');
            return `  - ${path}: ${err.message}`;
          });
          throw new Error(
            `Environment validation failed:\n${errors.join('\n')}\n\nPlease check your .env file and ensure all required variables are set.`,
          );
        }
        return result.data;
      },
      validationOptions: {
        allowUnknown: false,
        abortEarly: false,
      },
    }),
    SentryModule.forRoot(),
    AuthModule,
    AdminModule,
    CoreModule,
    AgentModule,
    MessagesModule,
    CalendarModule,
    EventEmitterModule.forRoot(),
    NotificationModule,
    ProvidersSyncModule,
    QueueModule,
    SeoPlanModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter,
    },
    PrismaService,
    NotificationListener,
    // Activity pipeline listeners react to ActivityImportedEvent, which is
    // emitted in-process by ActivityProcessingProcessor: register them only
    // in the worker process, next to that processor. See app-role.util.ts.
    ...(workerFlags.activityProcessing
      ? [
          TrainingLoadListener,
          ActivityFeedbackListener,
          ActivityPushNotificationListener,
        ]
      : []),
    ActivityFeedbackExtractionListener,
    WorkoutSyncListener,
  ],
})
export class AppModule {}
