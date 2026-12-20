/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  poweredByHeader: false,
  // Shown in the footer as "Updated <date>": the day this version was built and deployed.
  env: { NEXT_PUBLIC_UPDATED_AT: new Date().toISOString() },
  // The share-image route reads these fonts from disk at runtime.
  outputFileTracingIncludes: {
    "/api/og": ["./app/api/og/*.woff"],
    "/api/card": ["./app/api/og/*.woff"],
  },
};

export default nextConfig;
