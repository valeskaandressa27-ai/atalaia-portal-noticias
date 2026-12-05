import { AppError } from '../lib/errors';
import { hashPassword } from '../lib/password';
import { prisma } from '../lib/prisma';

export const adminService = {
  /**
   * Lista os administradores. `isOwner` marca o primeiro administrador (o de menor id, criado na
   * configuração inicial): essa conta não pode ser removida por ninguém.
   */
  async list() {
    const admins = await prisma.admin.findMany({
      select: { id: true, name: true, email: true, createdAt: true },
      orderBy: { id: 'asc' },
    });
    const ownerId = admins.at(0)?.id;
    return admins.map((admin) => ({ ...admin, isOwner: admin.id === ownerId }));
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

  /**
   * Remove um administrador. Regras de segurança:
   * - ninguém remove a própria conta (evita se trancar fora do painel);
   * - ninguém remove o primeiro administrador (menor id, criado na configuração inicial): a dona
   *   do site não pode ser tirada do painel por uma conta aprovada depois;
   * - nunca remove o último administrador: sem nenhum, a tela de setup voltaria a ficar
   *   aberta e qualquer visitante poderia criar o "primeiro" administrador;
   * - as linhas de Admin são travadas (FOR UPDATE) dentro da transação, então duas remoções
   *   simultâneas (A remove B enquanto B remove A) não conseguem zerar os administradores;
   * - as sessões da conta removida caem na hora: o middleware exige que o admin exista;
   * - os tokens de redefinição de senha dela são apagados em cascata (onDelete: Cascade).
   */
  async remove(id: number, actorId: number) {
    if (id === actorId) {
      throw new AppError(409, 'CANNOT_DELETE_SELF', 'Você não pode remover a sua própria conta.');
    }
    await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: number }[]>`SELECT "id" FROM "Admin" ORDER BY "id" FOR UPDATE`;
      const ids = rows.map((row) => Number(row.id));
      if (!ids.includes(actorId)) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Autenticação necessária.');
      }
      if (!ids.includes(id)) {
        throw new AppError(404, 'ADMIN_NOT_FOUND', 'Administrador não encontrado.');
      }
      if (id === Math.min(...ids)) {
        throw new AppError(409, 'OWNER_PROTECTED', 'A conta do primeiro administrador não pode ser removida.');
      }
      if (ids.length <= 1) {
        throw new AppError(409, 'LAST_ADMIN', 'Não é possível remover o último administrador.');
      }
      await tx.admin.delete({ where: { id } });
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
