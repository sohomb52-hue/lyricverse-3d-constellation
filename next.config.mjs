/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  allowedDevOrigins: [
    '**.run.app',
    '*.asia-southeast1.run.app',
    '**.google.com',
    '**.googleusercontent.com',
    '127.0.0.1',
    'localhost',
  ],
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
