import path from 'path';
import fs from 'fs';
import { defineConfig, loadEnv, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

type ChunkGraph = {
  getModuleIds: () => IterableIterator<string>;
  getModuleInfo: (id: string) => { isEntry: boolean; importedIds: readonly string[] } | null;
};

/** Módulos baixados na abertura: tudo que a entrada alcança por import estático. */
const collectInitialModules = ({ getModuleIds, getModuleInfo }: ChunkGraph): Set<string> => {
  const initial = new Set<string>();
  const pending = [...getModuleIds()].filter(id => getModuleInfo(id)?.isEntry);
  while (pending.length) {
    const id = pending.pop()!;
    if (initial.has(id)) continue;
    initial.add(id);
    pending.push(...(getModuleInfo(id)?.importedIds ?? []));
  }
  return initial;
};

export default defineConfig(({ mode, command }) => {
  let initialModules: Set<string> | null = null;
  const env = loadEnv(mode, '.', '');
  const isDev = command === 'serve';
  const isElectronBuild = mode === 'electron' || process.env.BUILD_TARGET === 'electron';
  // Try to read version_app_mask from app_version.txt
  let buildId = '0.0.1';
  try {
    const versionPath = path.resolve(__dirname, 'public/app_version.txt');
    if (fs.existsSync(versionPath)) {
      const data = JSON.parse(fs.readFileSync(versionPath, 'utf-8'));
      buildId = data.version_app_mask || '0.0.1';
    }
  } catch (e) {
    console.warn('Could not read app_version.txt, using default version');
  }

  // Detector de rosto (foto de perfil): o WASM do MediaPipe é servido pelo próprio
  // app, sem CDN — funciona offline no APK. Copiado de node_modules a cada dev/build
  // (9 MB; fora do git). Só a variante SIMD: WebViews/navegadores atuais suportam.
  // O modelo (public/mediapipe/blaze_face_short_range.tflite) fica versionado.
  try {
    const srcDir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
    const dstDir = path.resolve(__dirname, 'public/mediapipe/wasm');
    fs.mkdirSync(dstDir, { recursive: true });
    for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
      const src = path.join(srcDir, file);
      const dst = path.join(dstDir, file);
      if (fs.existsSync(src) && (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size)) {
        fs.copyFileSync(src, dst);
      }
    }
  } catch (e) {
    console.warn('Could not copy MediaPipe wasm to public/mediapipe/wasm', e);
  }

  // Landing na raiz também no dev/preview (em produção quem faz isso é o nginx.conf):
  // "/" serve public/about.html e o app fica em /app (fallback de SPA do Vite).
  const landingAtRoot: PluginOption = (() => {
    const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
      if (req.url === '/' || req.url?.startsWith('/?')) req.url = '/about.html' + req.url.slice(1);
      else if (req.url?.split('?')[0] === '/reset-password') req.url = req.url.replace('/reset-password', '/about.html');
      next();
    };
    return {
      name: 'siges-landing-at-root',
      configureServer(server) { server.middlewares.use(rewrite); },
      configurePreviewServer(server) { server.middlewares.use(rewrite); },
    };
  })();

  // Only use Electron plugins for explicit Electron builds.
  const plugins: PluginOption[] = [
    landingAtRoot,
    react(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      protocolImports: true,
      // Sem polyfill de `crypto` (~210 KB gzip na abertura): só o crypto-js o pedia,
      // e ele usa o `crypto` nativo do navegador/WebView quando existe.
      exclude: ['crypto'],
    })
  ];
  
  if (!isDev && isElectronBuild) {
    plugins.push(
      electron([
        {
          entry: 'electron/main.ts',
          vite: {
            build: {
              outDir: 'dist-electron',
              rollupOptions: {
                external: ['electron'],
              },
            },
          },
        },
        {
          entry: 'electron/preload.ts',
          onstart(options) {
            options.reload();
          },
          vite: {
            build: {
              outDir: 'dist-electron',
              rollupOptions: {
                external: ['electron'],
              },
            },
          },
        },
      ])
    );
    // Sem vite-plugin-electron-renderer: ele injeta require() na tela, que roda sem Node (nodeIntegration: false).
  }

  return {
    base: mode === 'android' || isElectronBuild ? './' : '/',
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: {
        '/osrm': {
          target: 'https://router.project-osrm.org',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/osrm/, ''),
          secure: false,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          }
        },
        '/webhook': {
          target: 'https://services-n8n-webhook.2unk5k.easypanel.host',
          changeOrigin: true,
          secure: false,
        },
        '/realtime': {
          target: 'https://vps.supabase.siges-app.com.br',
          changeOrigin: true,
          secure: false,
          ws: true,
        }
      }
    },
    preview: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true
    },
    plugins,
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id, graph) {
            if (id.includes('node_modules')) {
              if (id.includes('@react-pdf') || id.includes('pdfkit') || id.includes('blob-stream') || id.includes('fontkit')) {
                return 'pdf-vendor';
              }
              if (id.includes('xlsx')) {
                return 'excel-vendor';
              }
              if (id.includes('leaflet')) {
                return 'maps-vendor';
              }
              if (id.includes('@supabase')) {
                return 'supabase-vendor';
              }
              if (id.includes('react-icons')) {
                return 'icons-vendor';
              }
              // SDKs pesados usados só em fluxos específicos (IA): chunk próprio.
              if (id.includes('@google/genai') || id.includes('@google/generative-ai')) {
                return 'ai-vendor';
              }
              // Libs que a abertura não usa ficam fora do "vendor" (que é baixado
              // sempre): chunk próprio, carregado junto com a tela que precisa.
              initialModules ??= collectInitialModules(graph);
              if (!initialModules.has(id)) {
                if (id.includes('html5-qrcode')) return 'qr-vendor';
                if (id.includes('@mediapipe')) return 'face-vendor';
                if (id.includes('@dnd-kit')) return 'dnd-vendor';
                return 'lazy-vendor';
              }
              // Demais libs ficam em "vendor". NÃO retornar undefined aqui: libs
              // compartilhadas sem chunk definido são absorvidas pelos chunks
              // nomeados acima (pdf/aws/maps) e os tornam carregados na abertura.
              return 'vendor';
            }
          }
        }
      }
    },
    define: {
      'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
      '__BUILD_ID__': JSON.stringify(buildId)
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
  };
});
