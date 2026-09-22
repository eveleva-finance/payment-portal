/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pdf-parse', '@prisma/client'],
};

module.exports = nextConfig;
