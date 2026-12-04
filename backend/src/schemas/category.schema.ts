import { z } from 'zod';
import { cleanText } from './common';

export const categoryBodySchema = z.object({
  name: cleanText('Nome', 2, 50),
});
