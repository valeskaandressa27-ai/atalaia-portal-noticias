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

  async listSignupRequests() {
    return prisma.adminSignupRequest.findMany({
      select: { id: true, name: true, email: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  },

  async approveSignupRequest(id: number) {
    return prisma.$transaction(async (tx) => {
      const request = await tx.adminSignupRequest.findUnique({ where: { id } });
      if (!request) throw new AppError(404, 'SIGNUP_REQUEST_NOT_FOUND', 'Solicitação não encontrada.');
      const admin = await tx.admin.create({
        data: { name: request.name, email: request.email, passwordHash: request.passwordHash },
        select: { id: true, name: true, email: true, createdAt: true },
      });
      await tx.adminSignupRequest.delete({ where: { id } });
      return admin;
    });
  },

  async rejectSignupRequest(id: number) {
    const result = await prisma.adminSignupRequest.deleteMany({ where: { id } });
    if (result.count === 0) throw new AppError(404, 'SIGNUP_REQUEST_NOT_FOUND', 'Solicitação não encontrada.');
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
