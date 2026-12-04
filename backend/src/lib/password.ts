import bcrypt from 'bcryptjs';
import { config } from '../config';

// Custo do bcrypt: 12 em produção (≈ 250 ms por hash); 4 nos testes para a suíte rodar rápido.
const ROUNDS = config.NODE_ENV === 'test' ? 4 : 12;

// Hash válido (custo 12) de uma senha aleatória descartada. Usado quando o e-mail não existe,
// para que o tempo de resposta seja parecido e não revele quais e-mails estão cadastrados.
export const DUMMY_HASH = '$2a$12$WFjQo5hQOMHif5gHlF4O1uljhOhdQjTq.MQCg67feeEcbthGMUPgy';

export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
