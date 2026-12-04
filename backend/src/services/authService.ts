import { AppError } from '../lib/errors';
import { SessionPayload, signSession, verifySession } from '../lib/jwt';
import { DUMMY_HASH, verifyPassword } from '../lib/password';
import { adminRepository } from '../repositories/adminRepository';

export const authService = {
  async login(email: string, password: string) {
    const admin = await adminRepository.findByEmail(email);
    // Sempre compara um hash (mesmo quando o e-mail não existe): tempo de resposta parecido nos dois casos.
    const passwordOk = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);

    if (!admin || !passwordOk) {
      // Mensagem única: não revela se o e-mail existe.
      throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');
    }

    return {
      token: signSession(admin.id, admin.tokenVersion),
      admin: { id: admin.id, email: admin.email },
    };
  },

  /**
   * Invalida a sessão no servidor (incrementa tokenVersion).
   * - JWT ausente, inválido ou expirado: não há o que invalidar; retorna normalmente (logout idempotente).
   * - Falha ao gravar no banco: NÃO é engolida. O erro sobe até o tratador de erros (500 genérico) e o controller
   *   não limpa o cookie. Assim o usuário nunca "sai" na interface enquanto o token continua válido no servidor.
   */
  async logout(token: string | undefined) {
    if (!token) return;

    let session: SessionPayload;
    try {
      session = verifySession(token);
    } catch {
      return; // só a verificação do JWT é tolerante
    }

    await adminRepository.invalidateSessions(session.sub, session.tv);
  },
};
