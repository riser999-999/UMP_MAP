import type { NextRequest } from "next/server";
import { isDay } from "@/lib/filter";
import { cachedJson, failed, supabaseGet } from "@/lib/supabase";
import type { Match } from "@/lib/types";

export async function GET(request: NextRequest) {
  const day = request.nextUrl.searchParams.get("tag");
  if (!isDay(day)) return Response.json({ error: "Parameter tag fehlt oder ist ungültig" }, { status: 400 });
  try {
    return cachedJson(await supabaseGet<Match[]>(`rpc/get_matches?p_day=${day}`));
  } catch (error) {
    return failed(error);
  }
}
