import type { Request, Response } from 'express';
import { app, ensureInitialized } from '../server-app.ts';

export default async function handler(req: Request, res: Response) {
  await ensureInitialized();
  return app(req, res);
}
