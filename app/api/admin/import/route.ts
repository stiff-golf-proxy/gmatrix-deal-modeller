import { timingSafeEqual } from "node:crypto";
import { applyImport, importSchema } from "@/lib/import/live-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One-off data import (POST JSON, Authorization: Bearer <IMPORT_TOKEN>). Disabled unless IMPORT_TOKEN
 * is set on the server — set it only for the duration of an import, then remove it.
 */
export async function POST(req: Request) {
  const token = process.env.IMPORT_TOKEN ?? "";
  if (token.length < 32)
    return Response.json({ error: "Not found" }, { status: 404 });
  const given = (req.headers.get("authorization") ?? "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (
    given.length !== token.length ||
    !timingSafeEqual(Buffer.from(given), Buffer.from(token))
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = importSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid payload", issues: parsed.error.issues.slice(0, 10) },
      { status: 400 },
    );
  try {
    return Response.json({ ok: true, result: await applyImport(parsed.data) });
  } catch (e) {
    return Response.json(
      { ok: false, error: (e as Error).message },
      { status: 422 },
    );
  }
}
