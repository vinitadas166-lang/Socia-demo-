import { NextRequest, NextResponse } from 'next/server';
import { createReadStream, existsSync, statSync } from 'fs';
import path, { extname, resolve } from 'path';
import { Readable } from 'stream';
import {
  getUploadRootDir,
  sanitizeUidSegment,
  verifyFirebaseIdTokenCached,
} from '@gitroom/frontend/lib/workspace-store';

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

function getSessionToken(req: NextRequest): string | undefined {
  const cookieToken = req.cookies.get('auth')?.value;
  if (cookieToken) return cookieToken;
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return undefined;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> }
) {
  const { path: pathSegments } = await params;
  if (!pathSegments || pathSegments.length === 0) {
    return new NextResponse('Not found', { status: 404 });
  }

  // Enforce authenticated owner-scoped access when serving per-user uploads
  const token = getSessionToken(request);
  const identity = token ? await verifyFirebaseIdTokenCached(token) : null;
  if (!identity) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  let safeUid: string;
  try {
    safeUid = sanitizeUidSegment(identity.uid);
  } catch {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  // Require the first segment to match the signed-in user's directory
  if (pathSegments[0] !== safeUid) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const uploadDir = getUploadRootDir();
  const filePath = resolve(uploadDir, ...pathSegments);

  if (!filePath.startsWith(uploadDir + path.sep)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  if (!existsSync(filePath)) {
    return new NextResponse('Not found', { status: 404 });
  }

  let stat;
  try {
    stat = statSync(filePath);
    if (!stat.isFile()) {
      return new NextResponse('Not found', { status: 404 });
    }
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }

  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    return new NextResponse('Unsupported media type', { status: 415 });
  }

  const baseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  };

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse('Invalid Range', { status: 416 });
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      end >= stat.size ||
      start > end
    ) {
      return new NextResponse('Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${stat.size}` },
      });
    }

    const stream = createReadStream(filePath, { start, end });
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Content-Length': String(end - start + 1),
      },
    });
  }

  const stream = createReadStream(filePath);
  return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Length': String(stat.size),
    },
  });
}
