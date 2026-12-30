import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Denní "ťuknutí" do databáze. Supabase na tarifu zdarma projekt po týdnu bez
// provozu uspí a appka pak padá na 504. Volá to Vercel Cron (viz vercel.json).
// Čte anonymně, takže přes RLS nevidí žádný řádek a ven vrací jen ok/chyba.
export const dynamic = "force-dynamic";

const TABULKY = ["settings", "employees", "rounds", "evaluations"];

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const vysledky = await Promise.all(
    TABULKY.map((t) =>
      supabase.from(t).select("user_id").limit(1).abortSignal(AbortSignal.timeout(8000)),
    ),
  );
  const chyba = vysledky.find((v) => v.error)?.error;
  if (chyba) {
    console.error("Ping databáze selhal:", chyba.message);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
