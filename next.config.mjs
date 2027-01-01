import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The footer shows which build testers are on (package.json "version").
  env: {
    NEXT_PUBLIC_APP_VERSION: JSON.parse(readFileSync(new URL("./package.json", import.meta.url)))
      .version,
  },
  // The Docker image (deploy/Dockerfile) builds a self-contained server; everywhere
  // else `next start` is used, which does not support standalone output.
  ...(process.env.NEXT_OUTPUT === "standalone" && { output: "standalone" }),
  // The app never uses next/image. With `unoptimized`, /_next/image answers 404 before any
  // decoding, which closes the GHSA-2xp9 image-optimizer RCE surface on 14.x.
  images: { unoptimized: true },
  poweredByHeader: false,
  // No page may be framed (clickjacking on one-click admin actions). Pages also get
  // the full nonce-based script CSP from src/proxy.ts; this header covers API
  // responses and static files too.
  // Reset links emailed before v0.7.0 land on the "ask the Super admin" page, not a 404.
  async redirects() {
    return [
      {
        source: "/auth/reset-password/:token",
        destination: "/auth/reset-password",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  // Without this, Next's build tracing infers the workspace root by walking
  // upward and — on Windows — ends up lstat-ing drive-root reserved files
  // (hiberfil.sys, pagefile.sys, etc.), throwing noisy EINVAL Watchpack errors
  // on every `next dev` start. Pinning the root here stops the upward walk.
  outputFileTracingRoot: __dirname,
  // Keep the headless-browser packages as runtime requires so webpack doesn't
  // try to bundle Chromium's binary/ESM internals.
  serverExternalPackages: ["puppeteer-core", "@sparticuz/chromium"],
  // Chromium's compressed binaries are read from disk at launch, which tracing can't see:
  // without this every PDF on Vercel failed with "@sparticuz/chromium/bin does not exist".
  // Only the routes that print, since the binaries are 67 MB. Print fonts are read from disk
  // by src/lib/documents/fonts.ts (also invisible to tracing) and go to every route (the
  // weekly report preview renders in a page).
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@fontsource/{carlito,caladea,didact-gothic}/files/*-latin-*.woff2"],
    ...Object.fromEntries(
      [
        "/api/**/pdf",
        "/api/**/preview",
        "/api/**/endorsement-letter",
        "/api/**/endorsement-letters",
        "/api/**/final-cover",
        "/api/**/time-reports/**",
        "/api/**/notice",
        "/api/**/waiver",
      ].map((route) => [route, ["./node_modules/@sparticuz/chromium/bin/**"]])
    ),
  },
};

export default nextConfig;
