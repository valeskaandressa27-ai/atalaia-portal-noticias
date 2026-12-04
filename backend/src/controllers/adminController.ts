import type { RequestHandler } from 'express';
import { createAdminSchema } from '../schemas/admin.schema';
import { adminService } from '../services/adminService';

export const list: RequestHandler = async (_req, res) => {
  res.json({ data: await adminService.list() });
};

export const create: RequestHandler = async (req, res) => {
  const input = createAdminSchema.parse(req.body);
  res.status(201).json({ data: await adminService.create(input) });
};
