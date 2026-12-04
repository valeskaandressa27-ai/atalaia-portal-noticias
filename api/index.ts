// Ponto de entrada serverless da Vercel.
// A Vercel executa este arquivo como uma Function a cada requisição em /api/*
// (veja os "rewrites" em vercel.json). O app Express é só exportado: ele NÃO chama
// listen(), porque não existe servidor permanente na Vercel.
import { createApp } from '../backend/src/app';

export default createApp();
