// @ts-check
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mermaidStubPath = path.resolve(__dirname, 'src/lib/mermaid-stub.js');
const shikiStubPath = path.resolve(__dirname, 'src/lib/shiki-stub.js');
const webInspectorStubPath = path.resolve(
  __dirname,
  'src/lib/web-inspector-stub.js'
);
const katexStubPath = path.resolve(__dirname, 'src/lib/katex-stub.js');
const polontoRealPath = path.resolve(
  __dirname,
  'src/components/launches/polonto'
);
const polontoRealTsxPath = path.resolve(
  __dirname,
  'src/components/launches/polonto.tsx'
);
const polontoDisabledPath = path.resolve(
  __dirname,
  'src/lib/polonto-disabled.tsx'
);
const copilotStubPath = path.resolve(__dirname, 'src/lib/copilotkit-stub.tsx');
const prismaTypesPath = path.resolve(__dirname, 'src/lib/prisma-client-types.ts');
const emptyModulePath = path.resolve(__dirname, 'src/lib/empty-module.js');

/** @type {import('next').NextConfig} */
const nextConfig = {
  productionBrowserSourceMaps: false,
  onDemandEntries: {
    maxInactiveAge: 5 * 60 * 1000,
    pagesBufferLength: 4,
  },
  serverExternalPackages: [
    'jsdom',
    'isomorphic-dompurify',
    'sharp',
    'firebase',
    'jsonwebtoken',
    'axios',
    'dayjs',
    'yup',
    'zod',
    'class-validator',
    'class-transformer',
    'i18next',
    'chart.js',
    'parse5',
    'twitter-text',
    'i18n-iso-countries',
    'remove-markdown',
    'striptags',
    'mime',
    'tldts',
  ],
  experimental: {
    proxyTimeout: 90_000,
    reactDebugChannel: false,
    cpus: 1,
    memoryBasedWorkersCount: true,
    webpackBuildWorker: false,
    webpackMemoryOptimizations: true,
    parallelServerCompiles: false,
    parallelServerBuildTraces: false,
    serverMinification: false,
    optimizePackageImports: [
      '@mantine/core',
      '@mantine/hooks',
      '@mantine/dates',
      'lodash',
    ],
  },
  images: {
    unoptimized: true,
  },
  turbopack: {
    resolveAlias: {
      'maplibre-gl': './src/lib/empty-module.js',
      'pino-pretty': './src/lib/empty-module.js',
      mermaid: './src/lib/mermaid-stub.js',
      shiki: './src/lib/shiki-stub.js',
      'shiki/engine/javascript': './src/lib/shiki-stub.js',
      cytoscape: './src/lib/empty-module.js',
      '@copilotkit/web-inspector': './src/lib/web-inspector-stub.js',
      katex: './src/lib/katex-stub.js',
      '@gitroom/frontend/components/launches/polonto':
        './src/lib/polonto-disabled.tsx',
      '@copilotkit/react-core': './src/lib/copilotkit-stub.tsx',
      '@copilotkit/react-ui': './src/lib/copilotkit-stub.tsx',
      '@copilotkit/react-textarea': './src/lib/copilotkit-stub.tsx',
      '@copilotkit/runtime-client-gql': './src/lib/copilotkit-stub.tsx',
      '@prisma/client': './src/lib/prisma-client-types.ts',
    },
  },
  webpack: (config, { dev }) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      'maplibre-gl': false,
      'pino-pretty': false,
      'mermaid$': mermaidStubPath,
      'shiki/engine/javascript$': shikiStubPath,
      'shiki$': shikiStubPath,
      'cytoscape$': emptyModulePath,
      '@copilotkit/web-inspector$': webInspectorStubPath,
      'katex$': katexStubPath,
      '@gitroom/frontend/components/launches/polonto$': polontoDisabledPath,
      [polontoRealPath]: polontoDisabledPath,
      [polontoRealTsxPath]: polontoDisabledPath,
      '@copilotkit/react-core$': copilotStubPath,
      '@copilotkit/react-ui$': copilotStubPath,
      '@copilotkit/react-textarea$': copilotStubPath,
      '@copilotkit/runtime-client-gql$': copilotStubPath,
      '@prisma/client$': prismaTypesPath,
    };
    config.cache = false;
    config.devtool = false;
    config.parallelism = 8;
    if (!dev && config.optimization) {
      config.optimization.minimize = false;
    }
    return config;
  },
  env: {
    NEXT_PUBLIC_POLOTNO: process.env.NEXT_PUBLIC_POLOTNO || '',
    NEXT_PUBLIC_FIREBASE_API_KEY:
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      process.env.VITE_FIREBASE_API_KEY ||
      '',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      process.env.VITE_FIREBASE_AUTH_DOMAIN ||
      '',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      '',
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      process.env.VITE_FIREBASE_STORAGE_BUCKET ||
      '',
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
      '',
    NEXT_PUBLIC_FIREBASE_APP_ID:
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      process.env.VITE_FIREBASE_APP_ID ||
      '',
    VITE_FIREBASE_API_KEY:
      process.env.VITE_FIREBASE_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      '',
    VITE_FIREBASE_AUTH_DOMAIN:
      process.env.VITE_FIREBASE_AUTH_DOMAIN ||
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      '',
    VITE_FIREBASE_PROJECT_ID:
      process.env.VITE_FIREBASE_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      '',
    VITE_FIREBASE_STORAGE_BUCKET:
      process.env.VITE_FIREBASE_STORAGE_BUCKET ||
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      '',
    VITE_FIREBASE_MESSAGING_SENDER_ID:
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
      '',
    VITE_FIREBASE_APP_ID:
      process.env.VITE_FIREBASE_APP_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      '',
  },
  reactStrictMode: false,
  async redirects() {
    const isLocalStorage =
      !process.env.STORAGE_PROVIDER || process.env.STORAGE_PROVIDER === 'local';
    return [
      {
        source: '/api/uploads/:path*',
        destination: isLocalStorage ? '/uploads/:path*' : '/404',
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const isLocalStorage =
      !process.env.STORAGE_PROVIDER || process.env.STORAGE_PROVIDER === 'local';
    return [
      {
        source: '/uploads/:path*',
        destination: isLocalStorage ? '/api/uploads/:path*' : '/404',
      },
    ];
  },
};

export default nextConfig;
