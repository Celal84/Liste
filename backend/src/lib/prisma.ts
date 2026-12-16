import { Prisma, PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

/** Hem normal istemciyi hem transaction istemcisini kabul eden tip. */
export type Db = PrismaClient | Prisma.TransactionClient;
