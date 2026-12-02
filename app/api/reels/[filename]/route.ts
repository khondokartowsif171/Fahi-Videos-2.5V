import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REELS_DIR = process.env.AURA_REELS_DIR || "/media/aura-reels";
const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,120}\.mp4$/;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!filename || !SAFE_FILENAME_RE.test(filename) || filename.includes("..")) {
    return NextResponse.json({ error: "Invalid reel filename" }, { status: 400 });
  }

  const fullPath = path.resolve(REELS_DIR, filename);
  if (!fullPath.startsWith(path.resolve(REELS_DIR) + path.sep)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(fullPath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ error: "Reel not found" }, { status: 404 });
  }

  const fileSize = stat.size;
  const range = req.headers.get("range");
  const baseHeaders: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "Access-Control-Allow-Origin": "*",
  };

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (isNaN(start) || isNaN(end) || start > end || start >= fileSize) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    const chunkSize = end - start + 1;
    const stream = fs.createReadStream(fullPath, { start, end });
    const readable = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
    return new NextResponse(readable, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Content-Length": String(chunkSize),
      },
    });
  }

  const stream = fs.createReadStream(fullPath);
  const readable = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
  return new NextResponse(readable, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(fileSize),
    },
  });
}

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!filename || !SAFE_FILENAME_RE.test(filename) || filename.includes("..")) {
    return new NextResponse(null, { status: 400 });
  }
  const fullPath = path.resolve(REELS_DIR, filename);
  if (!fullPath.startsWith(path.resolve(REELS_DIR) + path.sep)) {
    return new NextResponse(null, { status: 403 });
  }
  try {
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return new NextResponse(null, { status: 404 });
    return new NextResponse(null, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(stat.size),
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
