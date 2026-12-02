/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  // The share-image route reads these fonts from disk at runtime.
  outputFileTracingIncludes: {
    "/api/og": ["./app/api/og/*.woff"],
    "/api/card": ["./app/api/og/*.woff"],
  },
};

export default nextConfig;
