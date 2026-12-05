import { Global, Module } from '@nestjs/common';
import { AccessService } from './access/access.service';
import { AuditService } from './audit/audit.service';
import { SettingsService } from './settings/settings.service';

/** Services every feature module uses. */
@Global()
@Module({
  providers: [SettingsService, AuditService, AccessService],
  exports: [SettingsService, AuditService, AccessService],
})
export class CoreModule {}
