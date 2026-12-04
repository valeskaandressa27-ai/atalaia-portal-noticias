// Roda antes de cada arquivo de teste, ANTES de importar o app (o config lê process.env na importação).
import { assertSafeTestDatabaseUrl, productionDatabaseUrls, TEST_DATABASE_URL } from './testEnv';

// Revalida a cada arquivo de teste (sem abrir conexão) antes de apontar DATABASE_URL para o banco de teste.
assertSafeTestDatabaseUrl(TEST_DATABASE_URL, { productionUrls: productionDatabaseUrls(TEST_DATABASE_URL) });

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = 'segredo-somente-para-testes-0123456789-abcdefghij';
process.env.JWT_EXPIRES_IN_SECONDS = '3600';
process.env.CORS_ORIGINS = 'http://localhost:5173';
process.env.CLOUDINARY_CLOUD_NAME = 'teste';
process.env.CLOUDINARY_API_KEY = 'teste';
process.env.CLOUDINARY_API_SECRET = 'teste';
