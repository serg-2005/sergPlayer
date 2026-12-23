import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';

function webosClassicScriptPlugin(): Plugin {
  return {
    name: 'webos-classic-script',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        .replace(/\s+type="module"/g, '')
        .replace(/\s+crossorigin(?:="[^"]*")?/g, '')
        .replace(/<script\s+src="(\.\/assets\/[^"]+)"/g, '<script defer src="$1"');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [webosClassicScriptPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION || process.env.npm_package_version || '3.0.0-beta.1'),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    outDir: '../MyTVApp',
    emptyOutDir: true,
    target: 'chrome68',
    cssTarget: 'chrome61',
    minify: 'esbuild',
    sourcemap: false,
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    globals: true,
  },
} as never);
