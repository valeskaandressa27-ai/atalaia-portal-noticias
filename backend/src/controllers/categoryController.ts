import type { RequestHandler } from 'express';
import { categoryBodySchema } from '../schemas/category.schema';
import { idParamSchema } from '../schemas/common';
import { categoryService } from '../services/categoryService';

export const list: RequestHandler = async (_req, res) => {
  res.json({ data: await categoryService.list() });
};

export const create: RequestHandler = async (req, res) => {
  const { name } = categoryBodySchema.parse(req.body);
  res.status(201).json({ data: await categoryService.create(name) });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  const { name } = categoryBodySchema.parse(req.body);
  res.json({ data: await categoryService.update(id, name) });
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  await categoryService.remove(id);
  res.status(204).send();
};
