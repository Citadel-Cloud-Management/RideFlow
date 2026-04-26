import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env file based on `mode` in the current working directory.
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [
      react({
        // Enable fast refresh for development
        fastRefresh: true,
      }),
    ],

    // Path aliases for cleaner imports
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@components': path.resolve(__dirname, './src/components'),
        '@pages': path.resolve(__dirname, './src/pages'),
        '@services': path.resolve(__dirname, './src/services'),
        '@store': path.resolve(__dirname, './src/store'),
        '@hooks': path.resolve(__dirname, './src/hooks'),
        '@utils': path.resolve(__dirname, './src/utils'),
        '@types': path.resolve(__dirname, './src/types'),
        '@assets': path.resolve(__dirname, './src/assets'),
      },
    },

    // Development server configuration
    server: {
      port: 3000,
      host: true, // Listen on all addresses
      strictPort: true, // Exit if port is in use
      open: false, // Don't open browser automatically
      cors: true,
      // Security headers
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'geolocation=(self), microphone=(), camera=()',
      },
      // Proxy API requests to backend
      proxy: {
        '/api': {
          target: env.VITE_API_URL || 'http://localhost:4000',
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, '/api/v1'),
        },
        '/ws': {
          target: env.VITE_WS_URL || 'http://localhost:4000',
          changeOrigin: true,
          ws: true,
        },
      },
      // HMR configuration
      hmr: {
        overlay: true,
      },
    },

    // Preview server configuration (for testing production builds)
    preview: {
      port: 3001,
      host: true,
      strictPort: true,
      // Security headers for preview server
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'geolocation=(self), microphone=(), camera=()',
      },
    },

    // Build configuration
    build: {
      outDir: 'dist',
      sourcemap: mode === 'development',
      minify: mode === 'production' ? 'esbuild' : false,
      target: 'es2020',
      // Chunk size warning limit (in KB)
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          // Manual chunk splitting for better caching
          manualChunks: {
            // React core
            'vendor-react': ['react', 'react-dom'],
            // Routing
            'vendor-router': ['react-router-dom'],
            // Data fetching
            'vendor-query': ['@tanstack/react-query'],
            // State management
            'vendor-state': ['zustand'],
            // UI libraries
            'vendor-ui': ['@headlessui/react', '@heroicons/react'],
            // Utilities
            'vendor-utils': ['axios', 'date-fns', 'clsx', 'react-hot-toast'],
            // Maps
            'vendor-maps': ['leaflet', 'react-leaflet'],
            // WebSocket
            'vendor-socket': ['socket.io-client'],
          },
          // Asset file naming
          assetFileNames: (assetInfo) => {
            const info = assetInfo.name?.split('.') || [];
            const ext = info[info.length - 1];
            if (/png|jpe?g|svg|gif|tiff|bmp|ico/i.test(ext)) {
              return `assets/images/[name]-[hash][extname]`;
            }
            if (/woff|woff2|eot|ttf|otf/i.test(ext)) {
              return `assets/fonts/[name]-[hash][extname]`;
            }
            return `assets/[name]-[hash][extname]`;
          },
          chunkFileNames: 'assets/js/[name]-[hash].js',
          entryFileNames: 'assets/js/[name]-[hash].js',
        },
      },
      // CSS code splitting
      cssCodeSplit: true,
      // Disable CSS minification in dev for faster builds
      cssMinify: mode === 'production',
    },

    // Dependency optimization
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        '@tanstack/react-query',
        'zustand',
        'axios',
        'date-fns',
        'clsx',
        'react-hot-toast',
        'leaflet',
        'react-leaflet',
        'socket.io-client',
      ],
      exclude: [],
    },

    // Environment variables prefix
    envPrefix: 'VITE_',

    // Define global constants
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version || '1.0.0'),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },

    // ESBuild options
    esbuild: {
      // Drop console.log in production
      drop: mode === 'production' ? ['console', 'debugger'] : [],
      // Legal comments handling
      legalComments: 'none',
    },
  };
});
