import "server-only";

/** Lesender Zugriff auf die Data API. Läuft nur in den Route Handlern. */
export async function supabaseGet<T>(path: string): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL oder NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY fehlt");
  const response = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Supabase antwortet mit HTTP ${response.status}`);
  return response.json();
}

/** Der Abgleich läuft alle zwei Stunden, daher darf Vercel Antworten kurz zwischenspeichern. */
export function cachedJson(data: unknown): Response {
  return Response.json(data, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" },
  });
}

export function failed(error: unknown): Response {
  console.error(error instanceof Error ? error.message : error);
  return Response.json(
    { error: "Daten nicht verfügbar" },
    { status: 502, headers: { "Cache-Control": "no-store" } },
  );
}
