import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AdminDictionariesService } from './admin/admin-dictionaries.service';
import { AdminTeamsService } from './admin/admin-teams.service';
import { AdminUsersService } from './admin/admin-users.service';
import { AdminController } from './admin/admin.controller';
import { AuthModule } from './auth/auth.module';
import { CleanlinessController } from './cleanliness/cleanliness.controller';
import { CleanlinessService } from './cleanliness/cleanliness.service';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { ConfigModule } from './config/config.module';
import { CoreModule } from './core.module';
import { DailyController } from './daily/daily.controller';
import { DailyService } from './daily/daily.service';
import { DictionariesController } from './dictionaries/dictionaries.controller';
import { HealthController } from './health/health.controller';
import { MonitoringController } from './monitoring/monitoring.controller';
import { MonitoringService } from './monitoring/monitoring.service';
import { NoticesController } from './notices/notices.controller';
import { NoticesService } from './notices/notices.service';
import { OverviewController } from './overview/overview.controller';
import { OverviewService } from './overview/overview.service';
import { PeopleController } from './people/people.controller';
import { PlansController } from './plans/plans.controller';
import { PlansService } from './plans/plans.service';
import { PrismaModule } from './prisma/prisma.module';
import { PushSender, WebPushSender } from './push/push-sender';
import { PushController } from './push/push.controller';
import { PushService } from './push/push.service';
import { ReminderService } from './push/reminder.service';
import { ReportsController } from './reports/reports.controller';
import { PerformanceService } from './reports/performance.service';
import { ReportsService } from './reports/reports.service';
import { ManageController } from './manage/manage.controller';
import { RatingController } from './rating/rating.controller';
import { RatingService } from './rating/rating.service';
import { ManageService } from './manage/manage.service';
import { TeamController } from './team/team.controller';
import { TeamService } from './team/team.service';

@Module({
  imports: [ScheduleModule.forRoot(), ConfigModule, PrismaModule, CoreModule, AuthModule],
  controllers: [
    HealthController,
    DictionariesController,
    DailyController,
    TeamController,
    ManageController,
    RatingController,
    PlansController,
    OverviewController,
    ReportsController,
    PushController,
    NoticesController,
    PeopleController,
    CleanlinessController,
    MonitoringController,
    AdminController,
  ],
  providers: [
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    DailyService,
    MonitoringService,
    TeamService,
    PlansService,
    OverviewService,
    ReportsService,
    PerformanceService,
    PushService,
    ReminderService,
    { provide: PushSender, useClass: WebPushSender },
    AdminUsersService,
    ManageService,
    RatingService,
    AdminTeamsService,
    AdminDictionariesService,
    NoticesService,
    CleanlinessService,
  ],
})
export class AppModule {}
