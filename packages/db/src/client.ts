import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

/** Constructor options of PrismaClient for a PostgreSQL connection string. */
export function prismaClientOptions(connectionString: string) {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  return { adapter: new PrismaPg({ connectionString }) };
}

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient(prismaClientOptions(connectionString));
}
