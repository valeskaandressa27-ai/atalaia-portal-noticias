import { Router } from 'express';
import * as categories from '../controllers/categoryController';
import * as news from '../controllers/newsController';
import * as uploads from '../controllers/uploadController';
import * as admins from '../controllers/adminController';
import { requireAdmin } from '../middlewares/auth';
import { csrfProtection } from '../middlewares/csrf';
import { noStore } from '../middlewares/noStore';
import { imageUpload } from '../middlewares/upload';

// Rotas ADMINISTRATIVAS. A ordem dos middlewares importa:
// 1) noStore  2) requireAdmin (401 para visitantes)  3) csrfProtection (403 se a origem/cabeçalho forem suspeitos)
export const adminRoutes = Router();

adminRoutes.use(noStore, requireAdmin, csrfProtection);

adminRoutes.get('/admins', admins.list);
adminRoutes.get('/signup-requests', admins.listSignupRequests);
adminRoutes.post('/signup-requests/:id/approve', admins.approveSignupRequest);
adminRoutes.delete('/signup-requests/:id', admins.rejectSignupRequest);
adminRoutes.post('/admins', admins.create);
adminRoutes.delete('/admins/:id', admins.remove);

adminRoutes.get('/news', news.listAdmin);
adminRoutes.post('/news', news.create);
adminRoutes.get('/news/:id', news.getAdmin);
adminRoutes.put('/news/:id', news.update);
adminRoutes.delete('/news/:id', news.remove);
adminRoutes.patch('/news/:id/publish', news.publish);
adminRoutes.patch('/news/:id/unpublish', news.unpublish);

adminRoutes.get('/categories', categories.list);
adminRoutes.post('/categories', categories.create);
adminRoutes.put('/categories/:id', categories.update);
adminRoutes.delete('/categories/:id', categories.remove);

adminRoutes.post('/uploads', imageUpload, uploads.uploadImage);
