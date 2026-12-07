import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  preview: {
    host: "::",
    port: 10000,
    allowedHosts: ['sgvnigeria.com']
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    target: 'es2020',
    cssMinify: 'lightningcss',
    minify: 'esbuild',
    cssCodeSplit: true,
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 600,
    assetsInlineLimit: 4096,
    modulePreload: { polyfill: false },
    commonjsOptions: { transformMixedEsModules: false },
    rollupOptions: {
      maxParallelFileOps: 5,
      output: {
        manualChunks(id) {
          // Vite's preload helper — keep in vendor-utils so it does NOT anchor
          // a heavy chunk like vendor-pdf and force it onto the homepage's
          // static preload list.
          if (id.includes('vite/preload-helper') || id.includes('\0vite/preload-helper')) {
            return 'vendor-utils';
          }

          if (!id.includes('node_modules')) return;

          // Tiny shared utils used everywhere — put in their own micro-chunk
          // so heavy vendor chunks (charts/pdf/supabase) are NOT pulled into the
          // homepage's static graph just because clsx/tslib happens to live there.
          if (
            id.includes('/clsx/') ||
            id.includes('/tslib/') ||
            id.includes('/class-variance-authority/') ||
            id.includes('/tailwind-merge/')
          ) {
            return 'vendor-utils';
          }

          if (id.includes('recharts') || id.includes('/d3-') || id.includes('victory-vendor')) return 'vendor-charts';
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('/canvg/') || id.includes('/dompurify/')) return 'vendor-pdf';
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (id.includes('react-dom') || id.includes('scheduler') || id.includes('/react/')) return 'vendor-react';
          // Router + query are loaded on every page but should be cacheable
          // separately from the application entry so app updates don't force
          // re-downloading these stable libraries.
          if (id.includes('react-router') || id.includes('@remix-run/router')) return 'vendor-router';
          if (id.includes('@tanstack/react-query')) return 'vendor-query';
          if (id.includes('@radix-ui')) return 'vendor-radix';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('qrcode')) return 'vendor-qrcode';
          if (id.includes('framer-motion')) return 'vendor-motion';
        },
      },
    },
  },
  esbuild: {
    legalComments: 'none',
    drop: ['debugger'],
    pure: ['console.log', 'console.debug', 'console.info'],
  },
}));
