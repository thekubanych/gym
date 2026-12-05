import 'reflect-metadata';
import { loadEnvFiles } from './config/load-env';
loadEnvFiles();

import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { readEnv } from './config/env';

async function bootstrap() {
  const env = readEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app, env);
  app.enableShutdownHooks();
  await app.listen(env.API_PORT);
}
void bootstrap();
