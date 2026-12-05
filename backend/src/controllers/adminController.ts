import type { RequestHandler } from 'express';
import { createAdminSchema } from '../schemas/admin.schema';
import { adminService } from '../services/adminService';

export const listSignupRequests: RequestHandler = async (_req, res) => {
  res.json({ data: await adminService.listSignupRequests() });
};

export const approveSignupRequest: RequestHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Identificador inválido.' } });
  res.status(201).json({ data: await adminService.approveSignupRequest(id) });
};

export const rejectSignupRequest: RequestHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Identificador inválido.' } });
  await adminService.rejectSignupRequest(id);
  res.status(204).send();
};

export const list: RequestHandler = async (_req, res) => {
  res.json({ data: await adminService.list() });
};

export const remove: RequestHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Identificador inválido.' } });
  if (!req.admin) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Autenticação necessária.' } });
  await adminService.remove(id, req.admin.id);
  res.status(204).send();
};

export const create: RequestHandler = async (req, res) => {
  const input = createAdminSchema.parse(req.body);
  res.status(201).json({ data: await adminService.create(input) });
};
