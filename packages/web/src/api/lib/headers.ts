/** Shared headers for production and the managed preview. */
export function securityHeaders(dev = false): Record<string, string> {
  const https = (process.env.WEBSITE_URL ?? "").startsWith("https://");
  let storage: string[] = [];
  try {
    const url = new URL(process.env.S3_ENDPOINT ?? "");
    storage = [url.origin, `${url.protocol}//*.${url.host}`];
  } catch { /* storage not configured */ }
  const ancestors = ["'self'", ...(process.env.FRAME_ANCESTORS ?? "").split(/\s+/).filter(Boolean)];
  const directives = {
    "default-src": ["'self'"],
    "script-src": ["'self'", ...(dev ? ["'unsafe-inline'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
    "img-src": ["'self'", "data:", "blob:", ...storage],
    "media-src": ["'self'", "blob:", ...storage],
    "connect-src": ["'self'", ...storage, "https://r.lilstts.com", ...(dev ? ["ws:", "wss:"] : [])],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ancestors,
  };
  return {
    "Content-Security-Policy": Object.entries(directives).map(([k,v]) => `${k} ${v.join(" ")}`).join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-site",
    "X-Permitted-Cross-Domain-Policies": "none",
    ...(https ? {"Strict-Transport-Security": "max-age=31536000"} : {}),
    ...((process.env.FRAME_ANCESTORS ?? "").trim() ? {} : {"X-Frame-Options": "SAMEORIGIN"}),
  };
}