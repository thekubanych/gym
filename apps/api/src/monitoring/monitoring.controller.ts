import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import {
  type MonitoringExportQuery,
  monitoringExportQuerySchema,
  type MonitoringOverview,
  type MonitoringPersonResponse,
  type MonitoringQuery,
  monitoringQuerySchema,
  type MonitoringTeamResponse,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { IdPipe, ZodPipe } from '../common/zod.pipe';
import { buildMonitoringWorkbook } from './monitoring-workbook';
import { MonitoringService } from './monitoring.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Detailed progress of teams and people for the captain, trainer, head trainer and admin. */
@Controller('monitoring')
@Roles('CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @Get()
  overview(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(monitoringQuerySchema)) query: MonitoringQuery,
  ): Promise<MonitoringOverview> {
    return this.monitoring.overview(user, query);
  }

  @Get('export')
  async export(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(monitoringExportQuerySchema)) query: MonitoringExportQuery,
  ): Promise<StreamableFile> {
    const data = await this.monitoring.exportData(user, query);
    const file = await buildMonitoringWorkbook(data, query.locale);
    return new StreamableFile(file, {
      type: XLSX,
      disposition: `attachment; filename="progress-${query.scope}-${data.from}_${data.to}.xlsx"`,
      length: file.length,
    });
  }

  @Get('team/:teamId')
  team(
    @CurrentUser() user: AuthUser,
    @Param('teamId', IdPipe) teamId: string,
    @Query(new ZodPipe(monitoringQuerySchema)) query: MonitoringQuery,
  ): Promise<MonitoringTeamResponse> {
    return this.monitoring.team(user, teamId, query);
  }

  @Get('person/:id')
  person(
    @CurrentUser() user: AuthUser,
    @Param('id', IdPipe) id: string,
    @Query(new ZodPipe(monitoringQuerySchema)) query: MonitoringQuery,
  ): Promise<MonitoringPersonResponse> {
    return this.monitoring.person(user, id, query);
  }
}
