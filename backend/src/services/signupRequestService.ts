import { AppError } from '../lib/errors';
import { hashPassword } from '../lib/password';
import { prisma } from '../lib/prisma';

export const signupRequestService = {
  async request(input: { name: string; email: string; password: string }) {
    const [existingAdmin, existingRequest] = await Promise.all([
      prisma.admin.findUnique({ where: { email: input.email }, select: { id: true } }),
      prisma.adminSignupRequest.findUnique({ where: { email: input.email }, select: { id: true } }),
    ]);
    if (existingAdmin || existingRequest) {
      // Mensagem genérica evita confirmar se o e-mail já possui acesso ou solicitação.
      return;
    }
    const passwordHash = await hashPassword(input.password);
    try {
      await prisma.adminSignupRequest.create({
        data: { name: input.name, email: input.email, passwordHash },
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') return;
      throw error;
    }
  },
};
