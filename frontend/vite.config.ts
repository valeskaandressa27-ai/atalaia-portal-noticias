import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Em desenvolvimento, o Vite encaminha /api para o backend local (porta 3001).
// Assim o navegador enxerga frontend e API na MESMA origem — igual à produção na Vercel —
// e o cookie de sessão (SameSite=Strict) funciona sem configuração extra de CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3001', changeOrigin: false } },
  },
});
