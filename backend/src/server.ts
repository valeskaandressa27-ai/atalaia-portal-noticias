// Servidor local de desenvolvimento (npm run dev). Na Vercel este arquivo NÃO é usado: veja api/index.ts.
import { createApp } from './app';
import { config } from './config';

createApp().listen(config.PORT, () => {
  console.log(`API em http://localhost:${config.PORT}/api (ambiente: ${config.NODE_ENV})`);
});
