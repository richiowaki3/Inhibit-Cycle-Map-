import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Serves standalone `stereo/index.html` at `/stereo/` during dev,
 * and copies it into `dist/stereo/index.html` for GitHub Pages builds.
 */
function stereoStandalonePlugin(): Plugin {
  const rootDir = __dirname;
  const stereoSrc = path.resolve(rootDir, 'stereo/index.html');

  return {
    name: 'stereo-standalone',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/stereo' || req.url === '/stereo/' || req.url === '/stereo/index.html') {
          if (fs.existsSync(stereoSrc)) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(fs.readFileSync(stereoSrc, 'utf-8'));
            return;
          }
        }
        next();
      });
    },
    closeBundle() {
      const outDir = path.resolve(rootDir, 'dist/stereo');
      if (fs.existsSync(stereoSrc)) {
        fs.mkdirSync(outDir, { recursive: true });
        fs.copyFileSync(stereoSrc, path.join(outDir, 'index.html'));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), stereoStandalonePlugin()],
  base: './',
  server: {
    port: 5173,
    strictPort: false,
  },
});
