import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';

function splitTopLevelSelectors(sel: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const part = sel.slice(start, i).trim();
      if (part) out.push(part);
      start = i + 1;
    }
  }
  const last = sel.slice(start).trim();
  if (last) out.push(last);
  return out;
}

function splitGapValues(val: string): [string, string] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < val.length; i++) {
    const ch = val[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) {
      const token = val.slice(start, i).trim();
      if (token) parts.push(token);
      start = i + 1;
    }
  }
  const tail = val.slice(start).trim();
  if (tail) parts.push(tail);
  const row = parts[0] || '0';
  const col = parts[1] || row;
  return [row, col];
}

function rewriteFlexGapCss(css: string): string {
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end < 0) {
        out += css.slice(i);
        break;
      }
      out += css.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    const open = css.indexOf('{', i);
    if (open < 0) {
      out += css.slice(i);
      break;
    }
    const header = css.slice(i, open);
    let depth = 1;
    let j = open + 1;
    let quote: string | null = null;
    while (j < n && depth > 0) {
      const ch = css[j];
      if (quote) {
        if (ch === '\\') j++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '/' && css[j + 1] === '*') {
        const cEnd = css.indexOf('*/', j + 2);
        if (cEnd < 0) { j = n; break; }
        j = cEnd + 1;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
      }
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    const trimmedHeader = header.trim();
    if (/^@(?:media|supports|layer)\b/i.test(trimmedHeader)) {
      out += `${header}{${rewriteFlexGapCss(body)}}`;
    } else if (/^@/i.test(trimmedHeader)) {
      out += `${header}{${body}}`;
    } else {
      const gapMatch = body.match(/(^|;|\s)gap\s*:\s*([^;{}]+)\s*(;?)/i);
      const isGrid = /display\s*:\s*(?:inline-)?grid\b/i.test(body);
      if (gapMatch && !isGrid) {
        const [rowGap, colGap] = splitGapValues(gapMatch[2].trim());
        const cleanedBody = body.replace(/(^|;|\s)gap\s*:\s*[^;{}]+(?:;|$)/i, '$1');
        const isCol = /flex-direction\s*:\s*column(?:-reverse)?\b/i.test(cleanedBody);
        const isWrap = /flex-wrap\s*:\s*wrap(?:-reverse)?\b/i.test(cleanedBody);
        const sels = splitTopLevelSelectors(trimmedHeader);
        let extra = '';
        if (sels.length) {
          if (isCol) {
            const adj = sels.map((s) => `${s} > * + *`).join(', ');
            extra = `\n${adj} { margin-top: ${rowGap}; }`;
          } else if (isWrap) {
            const children = sels.map((s) => `${s} > *`).join(', ');
            const last = sels.map((s) => `${s} > *:last-child`).join(', ');
            extra = `\n${children} { margin-right: ${colGap}; margin-bottom: ${rowGap}; }\n${last} { margin-right: 0; }`;
          } else {
            const adj = sels.map((s) => `${s} > * + *`).join(', ');
            extra = `\n${adj} { margin-left: ${colGap}; }`;
          }
        }
        out += `${header}{${cleanedBody}}${extra}`;
      } else {
        out += `${header}{${body}}`;
      }
    }
    i = j;
  }
  return out;
}

function webosFlexGapPlugin(): Plugin {
  return {
    name: 'webos-flex-gap',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('.css')) return null;
      return { code: rewriteFlexGapCss(code), map: null };
    },
  };
}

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
  plugins: [webosFlexGapPlugin(), webosClassicScriptPlugin()],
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
    target: 'chrome53',
    cssTarget: 'chrome53',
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
