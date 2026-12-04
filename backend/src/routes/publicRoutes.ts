import { Router } from 'express';
import * as categories from '../controllers/categoryController';
import * as news from '../controllers/newsController';

// Rotas PÚBLICAS: somente leitura (GET) e somente notícias publicadas.
export const publicRoutes = Router();

publicRoutes.get('/news', news.listPublic);
publicRoutes.get('/news/:id', news.getPublic);
publicRoutes.get('/categories', categories.list);
