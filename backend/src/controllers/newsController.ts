import type { RequestHandler } from 'express';
import { idParamSchema } from '../schemas/common';
import { adminNewsQuerySchema, newsBodySchema, publicNewsQuerySchema } from '../schemas/news.schema';
import { newsService } from '../services/newsService';

// ---------- público ----------
export const listPublic: RequestHandler = async (req, res) => {
  const { page, pageSize, category } = publicNewsQuerySchema.parse(req.query);
  res.json(await newsService.listPublished({ page, pageSize, categorySlug: category }));
};

export const getPublic: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  res.json({ data: await newsService.getPublished(id) });
};

// ---------- administrativo ----------
export const listAdmin: RequestHandler = async (req, res) => {
  const query = adminNewsQuerySchema.parse(req.query);
  res.json(await newsService.listAll(query));
};

export const getAdmin: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  res.json({ data: await newsService.getById(id) });
};

export const create: RequestHandler = async (req, res) => {
  const body = newsBodySchema.parse(req.body);
  res.status(201).json({ data: await newsService.create(body) });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  const body = newsBodySchema.parse(req.body);
  res.json({ data: await newsService.update(id, body) });
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  await newsService.remove(id);
  res.status(204).send();
};

export const publish: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  res.json({ data: await newsService.publish(id) });
};

export const unpublish: RequestHandler = async (req, res) => {
  const { id } = idParamSchema.parse(req.params);
  res.json({ data: await newsService.unpublish(id) });
};
