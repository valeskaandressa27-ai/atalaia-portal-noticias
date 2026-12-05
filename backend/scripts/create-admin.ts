/**
 * Cria o PRIMEIRO administrador (ou redefine a senha com --reset).
 * Roda FORA da interface pública: não existe rota de cadastro de administradores.
 *
 * Uso interativo:       npm run create-admin
 * Uso não interativo:   ADMIN_EMAIL=voce@exemplo.com ADMIN_PASSWORD='...' npm run create-admin
 * Redefinir senha:      npm run create-admin -- --reset
 *
 * A senha é digitada de forma oculta, validada, e salva somente como hash bcrypt.
 * Ela nunca é impressa: toda mensagem de erro passa por redação (senha, hash e URLs de conexão).
 * Códigos de saída: 0 = sucesso; 1 = qualquer falha (nada é gravado em caso de falha antes da gravação).
 */
import 'dotenv/config';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { z } from 'zod';

const emailSchema = z.string().trim().toLowerCase().max(254).email();
const passwordSchema = z
  .string()
  .min(12, 'A senha deve ter pelo menos 12 caracteres.')
  .max(128, 'A senha deve ter no máximo 128 caracteres.')
  .regex(/[A-Za-z]/, 'A senha deve conter ao menos uma letra.')
  .regex(/[0-9]/, 'A senha deve conter ao menos um número.');

/** Erro com mensagem já própria para o usuário (não precisa de tradução/classificação). */
class UserFacingError extends Error {}

const DUPLICATE = 'Já existe um administrador com este e-mail. Use --reset para redefinir a senha.';

// Valores que NUNCA podem aparecer na saída. Cresce conforme a senha/hash são obtidos.
const secrets: (string | undefined)[] = [];

function remember(...values: (string | undefined)[]) {
  secrets.push(...values);
  // a senha embutida nas URLs de conexão também é segredo
  for (const raw of [process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED, process.env.DIRECT_URL]) {
    if (!raw) continue;
    secrets.push(raw);
    try {
      secrets.push(decodeURIComponent(new URL(raw).password));
    } catch {
      // URL inválida: o próprio valor inteiro já foi registrado
    }
  }
}

function redact(text: string): string {
  let safe = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) safe = safe.split(secret).join('[REDACTED]');
  }
  return safe.replace(/postgres(?:ql)?:\/\/[^\s'"`]+/gi, '[URL REDACTED]');
}

/** Transforma erros técnicos (Prisma, driver, rede) em mensagens claras e seguras. */
function describeFailure(error: unknown): string {
  if (error instanceof UserFacingError) return error.message;

  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth++) {
    const e = current as { code?: unknown; message?: unknown; cause?: unknown; meta?: unknown };
    parts.push(String(e.code ?? ''), String(e.message ?? ''), JSON.stringify(e.meta ?? ''));
    current = e.cause;
  }
  const text = parts.join(' ');

  const ownMessage = String((error as Error)?.message ?? '');
  if (ownMessage.startsWith('Configuração de ambiente inválida')) return ownMessage; // só nomes de variáveis, nunca valores
  if (/P2002|23505|unique constraint/i.test(text)) return DUPLICATE;
  if (/28P01|password authentication failed|authentication failed/i.test(text)) {
    return 'O banco recusou o usuário ou a senha informados em DATABASE_URL.';
  }
  if (/3D000|database "[^"]*" does not exist/i.test(text)) return 'O banco indicado em DATABASE_URL não existe.';
  if (/P2021|42P01|relation "[^"]*" does not exist|table .* does not exist/i.test(text)) {
    return 'As tabelas ainda não existem neste banco. Rode "npm run db:migrate:deploy" antes de criar o administrador.';
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNRESET|Can't reach database|connection terminated|getaddrinfo|timeout/i.test(text)) {
    return 'Não foi possível conectar ao banco. Confira DATABASE_URL, a rede e se o banco está acessível (no Neon, ele pode levar alguns segundos para acordar).';
  }

  const firstLine = redact(String((error as Error)?.message ?? error).split('\n')[0]).slice(0, 200);
  return `Erro inesperado ao acessar o banco. Detalhe: ${firstLine}`;
}

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve, reject) => {
    let muted = false;
    let answered = false;
    const output = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    // Entrada encerrada (Ctrl+D, pipe fechado) antes da resposta: é falha, não sucesso silencioso.
    rl.on('close', () => {
      if (!answered) reject(new UserFacingError('Entrada cancelada. Nada foi gravado.'));
    });
    rl.question(question, (answer) => {
      answered = true;
      muted = false;
      if (hidden) process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
    muted = hidden;
  });
}

async function main(): Promise<number> {
  const reset = process.argv.includes('--reset');
  remember(process.env.ADMIN_PASSWORD);

  // Importados aqui (e não no topo) para que um erro de configuração vire uma mensagem clara, e não um stack trace.
  const { prisma } = await import('../src/lib/prisma');
  const { hashPassword } = await import('../src/lib/password');

  try {
    const emailResult = emailSchema.safeParse(process.env.ADMIN_EMAIL ?? (await ask('E-mail do administrador: ')));
    if (!emailResult.success) throw new UserFacingError('E-mail inválido.');
    const email = emailResult.data;

    // Consulta o banco ANTES de pedir a senha: falhas de conexão e duplicidade aparecem logo.
    const existing = await prisma.admin.findUnique({ where: { email }, select: { id: true } });
    if (existing && !reset) throw new UserFacingError(DUPLICATE);
    if (!existing && reset) throw new UserFacingError('Administrador não encontrado para redefinir a senha.');

    const rawPassword = process.env.ADMIN_PASSWORD ?? (await ask('Senha (oculta): ', true));
    remember(rawPassword);
    const passwordResult = passwordSchema.safeParse(rawPassword);
    if (!passwordResult.success) throw new UserFacingError(passwordResult.error.issues[0].message);

    if (!process.env.ADMIN_PASSWORD) {
      const confirmation = await ask('Repita a senha: ', true);
      remember(confirmation);
      if (confirmation !== rawPassword) throw new UserFacingError('As senhas não conferem.');
    }

    const passwordHash = await hashPassword(passwordResult.data);
    remember(passwordHash);

    if (existing) {
      // tokenVersion + 1: derruba qualquer sessão aberta com a senha antiga
      await prisma.admin.update({ where: { id: existing.id }, data: { passwordHash, tokenVersion: { increment: 1 } } });
      console.log(`Senha redefinida para ${email}.`);
    } else {
      // Se outra execução criou o mesmo e-mail entre a consulta e agora, o índice único responde P2002 (tratado acima).
      await prisma.admin.create({ data: { email, passwordHash } });
      console.log(`Administrador criado: ${email}`);
    }
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(`Erro: ${redact(describeFailure(error))}`);
    process.exitCode = 1;
  },
);
