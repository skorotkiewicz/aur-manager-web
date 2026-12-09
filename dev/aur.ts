import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { AUR, AUR_USER_AGENT, DEV_AUR_HEADER, DEV_AUR_PATH } from "../src/app/aur/model.ts";

async function forward(url: URL, response: ServerResponse) {
  const signal = AbortSignal.timeout(8000);
  for (let redirects = 0; redirects < 4; redirects++) {
    const upstream = await fetch(url, {
      headers: { "User-Agent": AUR_USER_AGENT },
      redirect: "manual",
      signal,
    });
    const location = upstream.headers.get("location");
    if (location && upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel();
      const target = new URL(location, url);
      if (target.origin !== AUR) throw new Error("Unexpected AUR redirect");
      url = target;
      continue;
    }
    const body = Buffer.from(await upstream.arrayBuffer());
    response.statusCode = upstream.status;
    response.setHeader("Content-Type", upstream.headers.get("content-type") ?? "application/octet-stream");
    response.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(body);
    return;
  }
  throw new Error("Too many AUR redirects");
}

function localOrigin(request: IncomingMessage) {
  const { localAddress, localFamily, localPort } = request.socket;
  if (!localAddress || !localPort) return;
  const host = localFamily === "IPv6" ? `[${localAddress}]` : localAddress;
  return `http://${host}:${localPort}`;
}

export function aurDevBridge(): Plugin {
  return {
    name: "aur-dev-bridge",
    apply: "serve",
    configureServer(server) {
      // Workerd may fail on IPv4 even if the host can reach the same site on IPv6.
      // In Vite dev only, let Node handle the outbound connection instead.
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?", 1)[0];
        delete request.headers[DEV_AUR_HEADER];
        // Cloudflare's Vite adapter uses Node's raw header list.
        for (let i = request.rawHeaders.length - 2; i >= 0; i -= 2) {
          if (request.rawHeaders[i].toLowerCase() === DEV_AUR_HEADER) request.rawHeaders.splice(i, 2);
        }
        if (path === "/api/packages" || path === "/api/comments") {
          const origin = !server.config.server.https && localOrigin(request);
          if (origin) {
            request.headers[DEV_AUR_HEADER] = origin;
            request.rawHeaders.push(DEV_AUR_HEADER, origin);
          }
        }
        if (!path?.startsWith(`${DEV_AUR_PATH}/`)) return next();

        const suffix = request.url!.slice(DEV_AUR_PATH.length);
        if (
          request.method !== "GET" ||
          !/^\/(?:rpc\/v5\/search\/(?!\.{1,2}\?)[\w.-]{1,32}\?by=(?:maintainer|comaintainers)|pkgbase\/(?!\.{1,2}$)(?:[a-zA-Z0-9._+-]|%40|%2B){1,128})$/.test(
            suffix,
          )
        ) {
          response.statusCode = 404;
          return response.end();
        }
        void forward(new URL(`${AUR}${suffix}`), response).catch((error) => {
          server.config.logger.warn(`AUR dev request failed: ${error}`);
          response.statusCode = 502;
          response.end("Could not reach the AUR.");
        });
      });
    },
  };
}
