import { backendApiUrl, platformDomain } from './src/lib/deployment.mjs'
import { validateStorefrontBuild } from '../packages/http/hostedBuild.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.env.NODE_ENV === 'production') {
  backendApiUrl()
  platformDomain()
  // Local end-to-end tests start Next against an isolated loopback API.
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) validateStorefrontBuild(process.env)
}

const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const workspaceRoot = path.resolve(projectRoot, '..')
const fromStorefrontNodeModules = (packagePath) => path.resolve(projectRoot, 'node_modules', packagePath)
const lucideReactEntry = './node_modules/lucide-react/dist/esm/lucide-react.mjs'
const storefrontThemeEntry = './node_modules/@scaleup/storefront-theme/index.mjs'

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Preserve the listener's exact origin for internal rewrites. Normalizing
  // 127.0.0.1 to localhost makes Next proxy to itself and replace Host.
  skipProxyUrlNormalize: true,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-DNS-Prefetch-Control', value: 'on' }
      ]
    }]
  },
  turbopack: {
    root: workspaceRoot,
    resolveAlias: {
      'lucide-react': lucideReactEntry,
      '@scaleup/storefront-theme/journeys': './node_modules/@scaleup/storefront-theme/journeys.cjs',
      '@scaleup/storefront-theme': storefrontThemeEntry
    }
  },
  webpack: (config) => {
    config.resolve.alias['lucide-react'] = fromStorefrontNodeModules('lucide-react')
    config.resolve.alias['@scaleup/storefront-theme/journeys'] = fromStorefrontNodeModules('@scaleup/storefront-theme/journeys.cjs')
    config.resolve.alias['@scaleup/storefront-theme/money'] = fromStorefrontNodeModules('@scaleup/storefront-theme/money.cjs')
    config.resolve.alias['@scaleup/storefront-theme'] = fromStorefrontNodeModules('@scaleup/storefront-theme')
    return config
  },
  images: {
    // Uploaded storefront assets are served from Cloudinary. Unknown external
    // image hosts must render unoptimized in components instead of going
    // through Next Image optimization.
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com'
      }
    ]
  }
}

export default nextConfig
