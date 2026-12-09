import { AurClient, type AurPackage as RpcPackage } from "aur-maintainer-sdk";
import {
  AUR,
  AUR_USER_AGENT,
  BATCH_SIZE,
  DEV_AUR_HEADER,
  DEV_AUR_PATH,
  packageUrl,
  type AurComment,
  type AurPackage,
  type CommentBatch,
  type PackageLookup,
  type PackageRole,
} from "./model.ts";

function aurFetch(request: Request): typeof fetch {
  const devOrigin = import.meta.env?.DEV && request.headers.get(DEV_AUR_HEADER);
  return (input, init) => {
    if (!devOrigin) return fetch(input, init);
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== AUR) return fetch(input, init);
    const target = new URL(`${DEV_AUR_PATH}${url.pathname}${url.search}`, devOrigin);
    return fetch(input instanceof Request ? new Request(target, input) : target, init);
  };
}

export async function listPackages({ request }: { request: Request }) {
  const username = new URL(request.url).searchParams.get("username")?.trim();
  if (!username || !/^(?!\.{1,2}$)[\w.-]{1,32}$/.test(username)) {
    return Response.json({ error: "Enter a valid AUR username." }, { status: 400 });
  }
  const client = new AurClient({ fetch: aurFetch(request), timeoutMs: 9000, userAgent: AUR_USER_AGENT });
  const roles = ["maintainer", "comaintainers"] as const;
  // Search separately so a failure in one role doesn't hide results from the other.
  const results = await Promise.allSettled(roles.map((by) => client.search(username, { by })));
  const rows: RpcPackage[] = [];
  const unavailableRoles: PackageRole[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      rows.push(...result.value);
    } else {
      const role = roles[index];
      unavailableRoles.push(role);
      console.warn(`AUR package lookup failed (by=${role})`, result.reason);
    }
  });
  if (unavailableRoles.length === roles.length) {
    return Response.json(
      { error: "Could not load packages from the AUR. Please try again in a moment." },
      { status: 502 },
    );
  }
  const packages = new Map<string, AurPackage>();
  for (const item of rows.sort((a, b) => b.LastModified - a.LastModified)) {
    if (!packages.has(item.PackageBase) || item.Name === item.PackageBase) {
      packages.set(item.PackageBase, {
        name: item.PackageBase,
        version: item.Version,
        description: item.Description || "",
      });
    }
  }
  return Response.json({ packages: [...packages.values()], unavailableRoles } satisfies PackageLookup);
}

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  mdash: "—",
  ndash: "–",
  hellip: "…",
};
const decode = (text: string) =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original, entity: string) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()] ?? original;
    const hex = entity[1].toLowerCase() === "x";
    const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  });

export async function parseComments(response: Response, name: string): Promise<AurComment[]> {
  const parts: Record<string, { header: string; date: string; body: string }> = Object.create(null);
  const entry = (id: string) => (parts[id] ??= { header: "", date: "", body: "" });
  let headerId = "";
  let bodyId = "";
  let recognized = false;
  const rewriter = new HTMLRewriter()
    .on("#pkgbase-details, #pkgdetails, .package-comments", {
      element() {
        recognized = true;
      },
    })
    .on(".package-comments .comment-header", {
      element(el) {
        headerId = el.getAttribute("id")?.match(/^comment-(\d+)$/)?.[1] ?? "";
      },
      text(chunk) {
        if (headerId) entry(headerId).header += chunk.text;
      },
    })
    .on(".package-comments .comment-header .date", {
      text(chunk) {
        if (headerId) entry(headerId).date += chunk.text;
      },
    })
    .on(".package-comments .article-content", {
      element(el) {
        bodyId = el.getAttribute("id")?.match(/^comment-(\d+)-content$/)?.[1] ?? "";
      },
      text(chunk) {
        if (bodyId) entry(bodyId).body += chunk.text;
      },
    })
    .on(
      ".package-comments .article-content p, .package-comments .article-content li, .package-comments .article-content pre, .package-comments .article-content br",
      {
        element() {
          if (bodyId) entry(bodyId).body += "\n";
        },
      },
    );
  await rewriter.transform(response).arrayBuffer();
  if (!recognized) throw new Error("No AUR package details found");
  return Object.entries(parts).flatMap(([id, comment]) => {
    const stamp = comment.date.trim().match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?::(\d{2}))?\s*\(UTC\)/);
    if (!stamp) return [];
    const date = new Date(`${stamp[1]}T${stamp[2]}:${stamp[3] ?? "00"}Z`);
    if (!Number.isFinite(date.getTime())) return [];
    const author = decode(comment.header.trim().split(/\s+commented on\b/i)[0]).trim();
    const body = decode(comment.body)
      .trim()
      .replace(/\n(?:[\t ]*\n){2,}/g, "\n\n");
    return body
      ? [
          {
            id,
            author: author || "AUR user",
            date: date.toISOString(),
            body: body.slice(0, 8000),
            package: name,
          },
        ]
      : [];
  });
}

export async function listComments({ request }: { request: Request }) {
  const names = [...new Set(new URL(request.url).searchParams.getAll("package"))];
  if (
    !names.length ||
    names.length > BATCH_SIZE ||
    names.some((name) => !/^(?!\.{1,2}$)[a-zA-Z0-9@._+-]{1,128}$/.test(name))
  ) {
    return Response.json({ error: "Provide a valid batch of package names." }, { status: 400 });
  }
  const fetchPage = aurFetch(request);
  const batch: CommentBatch = { comments: [], failed: [] };
  const deadline = Date.now() + 24000;
  for (const [index, name] of names.entries()) {
    // One package at a time: its package-base URL may itself redirect to a second page.
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, 350));
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      batch.failed.push(...names.slice(index));
      break;
    }
    try {
      const response = await fetchPage(packageUrl(name), {
        signal: AbortSignal.timeout(Math.min(9000, remaining)),
        headers: { "User-Agent": AUR_USER_AGENT },
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        console.warn(`AUR comment lookup failed (${name}): HTTP ${response.status}`);
        if (response.status === 429 || response.status === 503) {
          batch.paused = true;
          batch.failed.push(...names.slice(index));
          break;
        }
        batch.failed.push(name);
        continue;
      }
      batch.comments.push(...(await parseComments(response, name)));
    } catch (error) {
      console.warn(`AUR comment lookup failed (${name})`, error);
      batch.failed.push(name);
    }
  }
  return Response.json(batch);
}
