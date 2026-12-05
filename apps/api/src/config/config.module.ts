import { Global, Module } from '@nestjs/common';
import { ClockService } from '../common/clock.service';
import { ENV, readEnv } from './env';

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => readEnv() }, ClockService],
  exports: [ENV, ClockService],
})
export class ConfigModule {}
