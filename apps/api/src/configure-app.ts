import { type NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { type Env } from './config/env';

export const API_PREFIX = 'api/v1';

/** Settings shared by the real server and the tests. */
export function configureApp(app: NestExpressApplication, env: Env): void {
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', true);
}
