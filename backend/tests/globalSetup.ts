// Roda UMA vez antes de todos os testes. Toda a lógica (e as travas de segurança) está em prepareTestDatabase.ts.
import { prepareTestDatabase } from './prepareTestDatabase';
import { TEST_DATABASE_URL } from './testEnv';

export default async function setup() {
  await prepareTestDatabase(TEST_DATABASE_URL);
}
