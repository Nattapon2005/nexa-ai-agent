/**
 * Validate the request Origin header safely across both direct local dev
 * and reverse-proxied deployments (Render, Vercel, Cloudflare, Nginx).
 */
export function isValidOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set<string>();

  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // ignore malformed request.url
  }

  if (process.env.NEXTAUTH_URL) {
    try {
      allowed.add(new URL(process.env.NEXTAUTH_URL).origin);
    } catch {
      // ignore
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (host) {
    if (forwardedProto) {
      allowed.add(`${forwardedProto}://${host}`);
    } else {
      allowed.add(`https://${host}`);
      allowed.add(`http://${host}`);
    }
  }

  return allowed.has(origin);
}

