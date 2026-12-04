// Somente para o teste de integração local: sobe a API REAL contra o banco local.
// ÚNICA substituição: o envio ao Cloudinary (rede externa bloqueada neste ambiente).
// Tudo mais (validação de tipo, magic bytes, limite de 4 MB, autenticação, CSRF) roda de verdade.
const path = require.resolve('../../backend/src/lib/cloudinary');
let n = 0;
require.cache[path] = {
  id: path, filename: path, loaded: true, children: [], paths: [], path,
  exports: {
    isCloudinaryConfigured: () => true,
    uploadImageBuffer: async (buf: Buffer) => `https://res.cloudinary.com/demo/image/upload/fake-${++n}-${buf.length}.png`,
  },
} as any;
require('../../backend/src/server');
