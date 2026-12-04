import type { RequestHandler } from 'express';
import { uploadService } from '../services/uploadService';

export const uploadImage: RequestHandler = async (req, res) => {
  const url = await uploadService.uploadImage(req.file);
  res.status(201).json({ data: { url } });
};
