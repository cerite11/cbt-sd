import path from 'node:path';
import express from 'express';
import { app, ensureInitialized, store } from './server-app.ts';

const IS_PROD = process.env.NODE_ENV === 'production';
const PORT =
  !IS_PROD || (process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT)
    ? Number(process.env.DEFAULT_APP_PORT || 3000)
    : Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();

async function startServer() {
  await ensureInitialized();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiComBaT SD Server running on http://0.0.0.0:${PORT} [storage=${store.mode}]`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
