import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import {
  SYSTEM,
  SYSTEM_NOVY,
  buildUserPrompt,
  buildUserPromptNovy,
  buildRevisedPrompt,
  parseGenerated,
  type GenerateInput,
  type GenerateInputNovy,
} from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 60;

// Model lze změnit přes env ANTHROPIC_MODEL (viz README).
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export async function POST(req: Request) {
  // Ověření přihlášení – generovat může jen přihlášený uživatel.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Nepřihlášeno." }, { status: 401 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "Chybí ANTHROPIC_API_KEY v nastavení serveru." },
      { status: 500 },
    );
  }

  let body: (GenerateInput | GenerateInputNovy) & { typ?: "stary" | "novy"; instrukce?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Neplatný vstup." }, { status: 400 });
  }

  const jeNovy = body.typ === "novy";
  const system = jeNovy ? SYSTEM_NOVY : SYSTEM;
  const userPrompt = body.instrukce
    ? buildRevisedPrompt(body as GenerateInput) // revize je stejná pro oba (pracuje nad hotovým JSON)
    : jeNovy
      ? buildUserPromptNovy(body as GenerateInputNovy)
      : buildUserPrompt(body as GenerateInput);

  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  try {
    const msg = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content: userPrompt }],
    });
    const raw = msg.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("");
    try {
      const generated = parseGenerated(raw);
      return NextResponse.json({ generated });
    } catch {
      // Nejčastěji useknutý text (dlouhá odpověď) nebo neplatný JSON od modelu.
      const useknuto = msg.stop_reason === "max_tokens";
      return NextResponse.json(
        {
          error: useknuto
            ? "Odpověď byla moc dlouhá a usekla se. Zkus to prosím znovu, nebo zkrať poznámky."
            : "Nepodařilo se zpracovat odpověď AI. Zkus to prosím znovu.",
        },
        { status: 502 },
      );
    }
  } catch (e) {
    const detail = e instanceof Error ? e.message : "neznámá chyba";
    return NextResponse.json(
      { error: "Generování selhalo: " + detail },
      { status: 502 },
    );
  }
}
