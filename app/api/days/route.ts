import { berlinToday, oldestSync } from "@/lib/format";
import { cachedJson, failed, supabaseGet } from "@/lib/supabase";
import type { DayCount, DaysResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [days, status] = await Promise.all([
      supabaseGet<DayCount[]>("rpc/get_match_days"),
      supabaseGet<{ season: number; last_success_at: string }[]>("sync_status?select=season,last_success_at"),
    ]);
    const dataAsOf = oldestSync(status, Number(berlinToday().slice(0, 4)));
    return cachedJson({ days, dataAsOf } satisfies DaysResponse);
  } catch (error) {
    return failed(error);
  }
}
