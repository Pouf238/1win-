/** @type {import('next').NextConfig} */

// Content-Security-Policy. Next.js a besoin de scripts inline (pas de nonce
// ici) ; 'unsafe-eval' n'est gardé qu'en développement (rechargement à chaud).
// Les appels réseau sont limités au projet Supabase configuré.
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const functionsUrl = (process.env.NEXT_PUBLIC_FUNCTIONS_URL || "").trim().replace(/\/+$/, "");
const connect = ["'self'"];
for (const u of [supabaseUrl, functionsUrl]) {
  if (/^https:\/\//.test(u)) {
    const origin = new URL(u).origin;
    connect.push(origin, origin.replace(/^https:/, "wss:"));
  }
}
const isDev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  `connect-src ${[...new Set(connect)].join(" ")}${isDev ? " ws: http://localhost:*" : ""}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Le lint ne doit pas bloquer le build (le typecheck reste actif).
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Anciennes adresses (prototype, PDF déjà émis) -> pages Next.js
  async redirects() {
    return [
      { source: "/verify.html", destination: "/verify", permanent: true },
      { source: "/app.html", destination: "/app", permanent: false },
      { source: "/admin.html", destination: "/admin", permanent: false },
      { source: "/index.html", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
