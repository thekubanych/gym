import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import {
  type IsoDate,
  type PerformanceReportQuery,
  performanceReportQuerySchema,
  type ReportLocale,
  type ReportPeriod,
  reportQuerySchema,
} from '@club/shared';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { buildPerformanceWorkbook } from './performance-workbook';
import { PerformanceService } from './performance.service';
import { reportTexts } from './report-texts';
import { buildReportWorkbook } from './report-workbook';
import { ReportsService } from './reports.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Weekly and monthly reports as Excel files, within what the viewer may see. */
@Controller('reports')
@Roles('CAPTAIN', 'COACH', 'HEAD_COACH', 'ADMIN')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly performance: PerformanceService,
  ) {}

  /** Performance workbook for any period (and one team, if asked), within the viewer's scope. */
  @Get('performance')
  async performanceReport(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(performanceReportQuerySchema)) query: PerformanceReportQuery,
  ): Promise<StreamableFile> {
    const data = await this.performance.collect(user, query);
    const file = await buildPerformanceWorkbook(data, query.locale);
    return new StreamableFile(file, {
      type: XLSX,
      disposition: `attachment; filename="club-performance-${data.from}_${data.to}.xlsx"`,
      length: file.length,
    });
  }

  @Get('export')
  async export(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(reportQuerySchema))
    query: { period: ReportPeriod; date?: IsoDate; locale: ReportLocale },
  ): Promise<StreamableFile> {
    const data = await this.reports.collect(user, query);
    const file = await buildReportWorkbook(data, reportTexts(query.locale));
    const span = data.period === 'month' ? data.from.slice(0, 7) : `${data.from}_${data.to}`;
    return new StreamableFile(file, {
      type: XLSX,
      disposition: `attachment; filename="club-report-${span}.xlsx"`,
      length: file.length,
    });
  }
}
