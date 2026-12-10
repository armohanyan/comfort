import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl, getApiOrigin } from "@/lib/api-base-url";

/**
 * Serves a catalog PDF from this site with `Content-Disposition: attachment`,
 * so the download button saves the file instead of opening it. The browser
 * ignores `<a download>` for files on another origin (the API / uploads host).
 */

const ID_PATTERN = /^[0-9a-f-]{36}$/i;

type DownloadRecord = {
  filename?: string;
  url?: string;
  downloadable?: boolean | number;
};

function resolveFileUrl(url: string): string | null {
  const origin = getApiOrigin();
  if (url.startsWith("/")) return `${origin}${url}`;
  try {
    const target = new URL(url);
    const allowed = new Set([new URL(origin).host]);
    const media = process.env.NEXT_PUBLIC_MEDIA_ORIGIN?.trim();
    if (media) allowed.add(new URL(media).host);
    return allowed.has(target.host) ? target.toString() : null;
  } catch {
    return null;
  }
}

function attachmentHeader(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!ID_PATTERN.test(id)) {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  let record: DownloadRecord;
  try {
    const res = await fetch(`${getApiBaseUrl()}/downloads/${id}`, { cache: "no-store" });
    if (!res.ok) return NextResponse.json({ message: "Not found" }, { status: 404 });
    record = (await res.json()) as DownloadRecord;
  } catch {
    return NextResponse.json({ message: "Service unavailable" }, { status: 503 });
  }

  const fileUrl = record.url && record.downloadable ? resolveFileUrl(record.url) : null;
  if (!fileUrl) {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  const file = await fetch(fileUrl, { cache: "no-store" }).catch(() => null);
  if (!file?.ok || !file.body) {
    return NextResponse.json({ message: "File unavailable" }, { status: 502 });
  }

  const filename = record.filename?.trim() || fileUrl.split("/").pop() || "catalog.pdf";
  const headers = new Headers({
    "Content-Type": file.headers.get("content-type") || "application/pdf",
    "Content-Disposition": attachmentHeader(filename),
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  const length = file.headers.get("content-length");
  if (length) headers.set("Content-Length", length);

  return new NextResponse(file.body, { status: 200, headers });
}
