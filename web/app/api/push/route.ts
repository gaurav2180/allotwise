import { NextResponse } from "next/server";
import { backendGet, clientIp } from "@/lib/backend";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store" };

/** Whether notifications are on, and the key a browser subscribes with. */
export async function GET(request: Request) {
  const res = await backendGet<{ enabled: boolean; publicKey: string | null }>("/push/key", {
    forwardedFor: clientIp(request.headers),
  });
  if (!res.ok) return NextResponse.json({ enabled: false, publicKey: null }, { headers: noStore });
  return NextResponse.json(res.data, { headers: noStore });
}

/**
 * Follow or stop following issues: `{ subscription, slugs }` replaces the list
 * this browser follows (empty stops all). Only a push endpoint, its keys and
 * IPO slugs pass through: never a PAN.
 */
export async function POST(request: Request) {
  const raw = await request.text().catch(() => null);
  if (raw === null || raw.length > 4096) {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Send a JSON body." } }, { status: 400, headers: noStore });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "Send a JSON body." } }, { status: 400, headers: noStore });
  }
  const { subscription, slugs } = (body ?? {}) as { subscription?: unknown; slugs?: unknown };
  const res = await backendGet<{ ok: boolean; slugs: string[] }>("/push/subscribe", {
    forwardedFor: clientIp(request.headers),
    json: { subscription, slugs },
  });
  if (!res.ok) {
    return NextResponse.json({ error: { code: res.code, message: res.message } }, { status: res.status, headers: noStore });
  }
  return NextResponse.json(res.data, { headers: noStore });
}
