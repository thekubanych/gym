import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, prismaClientOptions } from '@club/db';
import { ENV, type Env } from '../config/env';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    super(prismaClientOptions(env.DATABASE_URL));
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
