import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config';
import { hashPassword } from '../lib/password';
import { prisma } from '../lib/prisma';
import { sendPasswordResetEmail } from './emailService';

const TOKEN_TTL_MS = 30 * 60 * 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const passwordResetService = {
  async request(email: string): Promise<void> {
    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin) return;
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { adminId: admin.id } }),
      prisma.passwordResetToken.create({ data: { adminId: admin.id, tokenHash, expiresAt } }),
    ]);
    const resetUrl = new URL('/admin/reset-password', config.APP_URL);
    resetUrl.searchParams.set('token', rawToken);
    let sent = false;
    try {
      sent = await sendPasswordResetEmail(admin.email, resetUrl.toString());
    } catch {
      // Falha do provedor não pode alterar a resposta pública nem revelar se o e-mail existe.
      console.error('[email] Falha de conexão com o provedor de e-mail.');
    }
    if (!sent) await prisma.passwordResetToken.deleteMany({ where: { tokenHash } });
  },

  async reset(token: string, password: string): Promise<boolean> {
    const tokenHash = hashToken(token);
    const now = new Date();
    const passwordHash = await hashPassword(password);
    return prisma.$transaction(async (tx) => {
      const record = await tx.passwordResetToken.findFirst({
        where: { tokenHash, expiresAt: { gt: now } },
        select: { id: true, adminId: true },
      });
      if (!record) return false;
      const consumed = await tx.passwordResetToken.deleteMany({
        where: { id: record.id, tokenHash, expiresAt: { gt: now } },
      });
      if (consumed.count !== 1) return false;
      await tx.admin.update({
        where: { id: record.adminId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      });
      await tx.passwordResetToken.deleteMany({ where: { adminId: record.adminId } });
      return true;
    });
  },

  async validate(token: string): Promise<boolean> {
    return Boolean(await prisma.passwordResetToken.findFirst({
      where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
      select: { id: true },
    }));
  },
};
