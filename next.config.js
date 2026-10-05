/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pdfjs-dist', '@prisma/client'],
};

module.exports = nextConfig;
