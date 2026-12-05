import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { resetDb } from './helpers';

describe('Rate limit persistente em operações de autenticação', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('compartilha o limite entre instâncias diferentes da aplicação', async () => {
    const firstInstance = createApp();
    const secondInstance = createApp();
    const submit = (app: ReturnType<typeof createApp>) =>
      request(app)
        .post('/api/auth/password/forgot')
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ email: 'nao-cadastrado@portal.test' });

    expect((await submit(firstInstance)).status).toBe(202);
    expect((await submit(secondInstance)).status).toBe(202);
    expect((await submit(firstInstance)).status).toBe(202);

    const blocked = await submit(secondInstance);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(blocked.headers['retry-after']).toBeTruthy();

    const buckets = await prisma.$queryRaw<Array<{ count: number }>>`
      SELECT "count" FROM "RateLimitBucket" WHERE "scope" = 'auth:password-forgot'
    `;
    expect(buckets).toHaveLength(1);
    expect(buckets[0].count).toBe(4);
  });
});
