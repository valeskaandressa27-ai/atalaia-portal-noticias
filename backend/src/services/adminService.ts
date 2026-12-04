import { AppError } from '../lib/errors';
import { hashPassword } from '../lib/password';
import { prisma } from '../lib/prisma';

export const adminService = {
  async list() {
    return prisma.admin.findMany({
      select: { id: true, name: true, email: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  },

  async create(input: { name: string; email: string; password: string }) {
    if (await prisma.admin.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new AppError(409, 'ADMIN_EMAIL_IN_USE', 'Já existe um administrador com este e-mail.');
    }
    const passwordHash = await hashPassword(input.password);
    try {
      return await prisma.admin.create({
        data: { name: input.name, email: input.email, passwordHash },
        select: { id: true, name: true, email: true, createdAt: true },
      });
    } catch (error) {
      // Trata a corrida entre duas criações simultâneas sem expor detalhes do banco.
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new AppError(409, 'ADMIN_EMAIL_IN_USE', 'Já existe um administrador com este e-mail.');
      }
      throw error;
    }
  },
};
