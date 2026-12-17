/**
 * Server-side gzip for the app's own files and the Momentum Radar snapshot (16 Dec 2026). Visitors were downloading
 * about 18 MB uncompressed to open the Radar. Only complete GET responses are compressed; streamed endpoints are untouched.
 */
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import type { NextFunction, Request, Response } from "express";

const gzip = promisify(zlib.gzip);
const compressible = /\.(js|css|json|svg|html|txt|csv)$/i;
const contentType: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8",
};
const acceptsGzip = (req: Request) => /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));

/** Serve compressible files under root gzipped; anything else falls through to express.static. */
export function gzipStatic(root: string) {
  const base = path.resolve(root);
  const cache = new Map<string, { version: string; body: Promise<Buffer> }>();
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" || req.headers.range || !compressible.test(req.path) || !acceptsGzip(req)) return next();
    try {
      const file = path.resolve(base, `.${decodeURIComponent(req.path)}`);
      if (!file.startsWith(base + path.sep)) return next();
      const stat = await fs.promises.stat(file);
      if (!stat.isFile() || stat.size < 1024) return next();
      const version = `${stat.size}-${Math.trunc(stat.mtimeMs)}`;
      let entry = cache.get(file);
      if (!entry || entry.version !== version) {
        entry = { version, body: fs.promises.readFile(file).then((bytes) => gzip(bytes) as Promise<Buffer>) };
        cache.set(file, entry);
        entry.body.catch(() => cache.delete(file));
      }
      const body = await entry.body;
      res.setHeader("Content-Type", contentType[path.extname(file).toLowerCase()]);
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("ETag", `W/"${version}-gz"`);
      // Built asset names carry a content hash, so a browser may keep them; everything else is revalidated.
      res.setHeader("Cache-Control", req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=0");
      if (req.headers["if-none-match"] === `W/"${version}-gz"`) return res.status(304).end();
      res.setHeader("Content-Encoding", "gzip");
      return res.end(body);
    } catch {
      return next();
    }
  };
}

const jsonCache = new Map<string, { version: string; body: Promise<Buffer> }>();
/** JSON reply, gzipped once per name and version (for example one daily Radar snapshot). */
export async function sendCachedJson(req: Request, res: Response, name: string, version: string, build: () => unknown) {
  res.setHeader("Vary", "Accept-Encoding");
  if (!acceptsGzip(req)) return res.json(build());
  let entry = jsonCache.get(name);
  if (!entry || entry.version !== version) {
    entry = { version, body: gzip(Buffer.from(JSON.stringify(build()))) as Promise<Buffer> };
    jsonCache.set(name, entry);
    entry.body.catch(() => jsonCache.delete(name));
  }
  const body = await entry.body;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Encoding", "gzip");
  return res.end(body);
}
