import { prisma } from '../lib/prisma';

export const adminRepository = {
  findByEmail: (email: string) => prisma.admin.findUnique({ where: { email } }),

  findById: (id: number) => prisma.admin.findUnique({ where: { id } }),

  /** Incrementa tokenVersion só se o token apresentado ainda for o atual (operação atômica). */
  invalidateSessions: (id: number, tokenVersion: number) =>
    prisma.admin.updateMany({ where: { id, tokenVersion }, data: { tokenVersion: { increment: 1 } } }),
};
