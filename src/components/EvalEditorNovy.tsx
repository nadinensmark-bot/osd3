"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  type AnswersNovy,
  type Employee,
  type Generated,
  type Settings,
  OTAZKY_NOVY,
  prazdneOdpovediNovy,
} from "@/lib/types";
import { jmeno, dosadJmeno } from "@/lib/names";
import { exportDocx } from "@/lib/docx";

interface Props {
  uid: string;
  roundId: string;
  obdobi: string;
  settings: Settings;
  employee: Employee;
  evaluationId: string | null;
  initAnswers: AnswersNovy;
  initGenerated: Generated | null;
  initReward: string | null;
  minuleKategorie?: { nadpis: string; text: string }[];
  minuleCile?: string[];
  onStav: (status: "rozpracovano" | "hotovo") => void;
}

export default function EvalEditorNovy(props: Props) {
  const supabase = createClient();
  const [answers, setAnswers] = useState<AnswersNovy>(props.initAnswers || prazdneOdpovediNovy());
  const [gen, setGen] = useState<Generated | null>(props.initGenerated);
  const [reward, setReward] = useState(props.initReward || "");
  const [generuji, setGeneruji] = useState(false);
  const [chyba, setChyba] = useState("");
  const [instrukce, setInstrukce] = useState("");
  const [ulozeno, setUlozeno] = useState(false);

  const j = jmeno(props.employee.id);
  const zobrazeniJmeno = j ? dosadJmeno("{{celeJmeno}}", j) : props.employee.kod;

  // Refy drží vždy nejnovější stav i ID řádku, aby ukládání nepracovalo se zastaralou
  // hodnotou (React stav se aktualizuje opožděně) a nevznikaly dva INSERTy najednou.
  const evalIdRef = useRef<string | null>(props.evaluationId);
  const answersRef = useRef(answers);
  const genRef = useRef(gen);
  const rewardRef = useRef(reward);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const prvniRef = useRef(true);
  answersRef.current = answers;
  genRef.current = gen;
  rewardRef.current = reward;

  function setOtazka(key: string, kdo: "self" | "vedouci", value: number) {
    setAnswers((a) => ({
      ...a,
      odpovedi: { ...a.odpovedi, [key]: { ...a.odpovedi[key], [kdo]: value } },
    }));
  }
  function setPole<K extends keyof AnswersNovy>(k: K, v: AnswersNovy[K]) {
    setAnswers((a) => ({ ...a, [k]: v }));
  }

  // Uloží celý aktuální snapshot (odpovědi + vygenerovaný text + odměna).
  // Serializováno přes savingRef, aby se dva zápisy nepřekryly a nevznikl duplicitní INSERT.
  async function saveSnapshot(extra: { status?: string } = {}) {
    if (savingRef.current) {
      pendingRef.current = true;
      return;
    }
    savingRef.current = true;
    try {
      const updated_at = new Date().toISOString();
      const payload = {
        answers: answersRef.current,
        generated: genRef.current,
        reward_amount: rewardRef.current,
        ...extra,
      };
      if (evalIdRef.current) {
        const { error } = await supabase
          .from("evaluations")
          .update({ ...payload, updated_at })
          .eq("id", evalIdRef.current);
        if (error) setChyba("Uložení selhalo: " + error.message);
      } else {
        const { data, error } = await supabase
          .from("evaluations")
          .insert({
            user_id: props.uid,
            round_id: props.roundId,
            employee_id: props.employee.id,
            status: "rozpracovano",
            ...payload,
            updated_at,
          })
          .select()
          .single();
        if (error) {
          setChyba("Uložení selhalo: " + error.message);
        } else if (data) {
          evalIdRef.current = data.id;
          props.onStav("rozpracovano");
        }
      }
    } finally {
      savingRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void saveSnapshot();
      }
    }
  }

  // Automatické průběžné ukládání: cokoliv změníš (odpovědi, text, cíle, odměna)
  // se po krátké pauze samo uloží, takže se nic neztratí ani při přepnutí člověka či reloadu.
  useEffect(() => {
    if (prvniRef.current) {
      prvniRef.current = false;
      return;
    }
    const t = setTimeout(() => {
      void saveSnapshot();
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, gen, reward]);

  async function ulozOdpovedi() {
    await saveSnapshot();
    setUlozeno(true);
    setTimeout(() => setUlozeno(false), 2000);
  }

  async function generuj(withInstrukce = false) {
    setGeneruji(true);
    setChyba("");
    try {
      const body = {
        typ: "novy" as const,
        obdobi: props.obdobi,
        pozice: props.employee.pozice,
        pohlavi: props.employee.pohlavi,
        nastup: props.employee.nastup,
        answers,
        minuleKategorie: props.minuleKategorie,
        minuleCile: props.minuleCile,
        instrukce: withInstrukce ? instrukce : undefined,
        predchoziVystup: withInstrukce ? gen || undefined : undefined,
      };
      const res = await fetch("/api/generovat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chyba generování.");
      genRef.current = data.generated;
      setGen(data.generated);
      await saveSnapshot();
      if (withInstrukce) setInstrukce("");
    } catch (e) {
      setChyba(e instanceof Error ? e.message : "Chyba.");
    } finally {
      setGeneruji(false);
    }
  }

  async function oznacHotovo() {
    await saveSnapshot({ status: "hotovo" });
    props.onStav("hotovo");
  }

  async function stahni() {
    if (!gen) return;
    await saveSnapshot();
    await exportDocx({
      generated: gen,
      jmeno: j,
      kod: props.employee.kod,
      pozice: props.employee.pozice,
      obdobi: props.obdobi,
      settings: props.settings,
      rewardAmount: reward,
      datum: new Date().toLocaleDateString("cs-CZ"),
    });
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <span style={{ background: "var(--navy)", color: "#fff", padding: "0.15rem 0.6rem", borderRadius: 6, fontWeight: 700, fontSize: "0.82rem" }}>
          {props.employee.kod}
        </span>
        <strong style={{ fontSize: "1.15rem" }}>{zobrazeniJmeno}</strong>
      </div>
      {!j && (
        <p style={{ color: "var(--bordo)", fontSize: "0.82rem", marginBottom: 10 }}>
          Tento kód nemá u tebe přiřazené jméno. Doplň ho v sekci Zaměstnanci, jinak bude ve Wordu jen kód.
        </p>
      )}

      {/* DOTAZNÍK */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ fontWeight: 700, marginBottom: 4 }}>Evaluace osobních výkonů</h3>
        <p style={{ color: "var(--muted)", fontSize: "0.82rem", marginBottom: 16 }}>
          U každé otázky zaškrtni <b>co zvolil zaměstnanec</b> ve svém dotazníku a <b>jak to vidíš ty</b>.
          Škála: <b>1 = vynikající</b>, 2 = nadprůměrný, 3 = standardní, 4 = vyžaduje zlepšení, <b>5 = nepřijatelný</b>. „–" = nevyplněno.
        </p>

        <div style={{ display: "grid", gap: 16 }}>
          {OTAZKY_NOVY.map((o) => {
            const d = answers.odpovedi[o.key] || { self: 0, vedouci: 0 };
            return (
              <div key={o.key} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
                <div style={{ fontWeight: 600, fontSize: "0.92rem", marginBottom: 2 }}>
                  {o.kratky}
                  {o.nepovinna && <span style={{ color: "var(--muted)", fontWeight: 400 }}> (nepovinné)</span>}
                </div>
                <div style={{ color: "var(--muted)", fontSize: "0.78rem", marginBottom: 8 }}>{o.plny}</div>
                <Skala label="Zaměstnanec" value={d.self} onChange={(v) => setOtazka(o.key, "self", v)} />
                <Skala label="Vedoucí (ty)" value={d.vedouci} onChange={(v) => setOtazka(o.key, "vedouci", v)} zvyraznit />
              </div>
            );
          })}
        </div>

        {/* CHARAKTERISTIKA */}
        <div style={{ marginTop: 16 }}>
          <label className="label">Charakteristika třemi slovy</label>
          <input
            className="input"
            value={answers.charakteristika}
            onChange={(e) => setPole("charakteristika", e.target.value)}
            placeholder="např. ochotná, pečlivá, spolehlivá"
          />
        </div>

        {/* STÍŽNOSTI */}
        <div style={{ marginTop: 16 }}>
          <label className="label">Oprávněné stížnosti na zaměstnance (rodina klienta, kolegové, klienti)</label>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              className={answers.stiznosti ? "btn btn-primary" : "btn btn-ghost"}
              onClick={() => setPole("stiznosti", true)}
            >
              ANO
            </button>
            <button
              type="button"
              className={!answers.stiznosti ? "btn btn-primary" : "btn btn-ghost"}
              onClick={() => setPole("stiznosti", false)}
            >
              NE
            </button>
          </div>
          {answers.stiznosti && (
            <textarea
              className="textarea"
              value={answers.stiznostiDetail}
              onChange={(e) => setPole("stiznostiDetail", e.target.value)}
              placeholder="Počet, druh a závažnost stížností..."
            />
          )}
        </div>

        {/* POZNÁMKY */}
        <div style={{ marginTop: 16 }}>
          <label className="label">Další poznámky k zaměstnanci a jeho výkonu (nepovinné)</label>
          <textarea
            className="textarea"
            value={answers.poznamky}
            onChange={(e) => setPole("poznamky", e.target.value)}
            placeholder="Např. plní větší rozsah úkolů než ostatní, účast na supervizi..."
          />
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={ulozOdpovedi}>Uložit odpovědi</button>
          <button className="btn btn-primary" onClick={() => generuj(false)} disabled={generuji}>
            {generuji ? "Generuji..." : gen ? "Vygenerovat znovu" : "Vygenerovat hodnocení"}
          </button>
          {ulozeno && <span style={{ color: "green", fontSize: "0.85rem" }}>Uloženo ✓</span>}
          {chyba && <span style={{ color: "var(--bordo)", fontSize: "0.85rem" }}>{chyba}</span>}
        </div>
      </div>

      {/* VÝSTUP */}
      {gen && (
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 4 }}>Návrh hodnocení a cílů</h3>
          <p style={{ color: "var(--muted)", fontSize: "0.82rem", marginBottom: 14 }}>
            Cokoliv přepiš rovnou v textu. Nebo zadej instrukci dole a nech to přegenerovat.
          </p>

          <details style={{ marginBottom: 14 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--navy)" }}>
              Náhled, jak to bude vypadat se jménem
            </summary>
            <div style={{ background: "#fafbfc", border: "1px solid var(--line)", borderRadius: 8, padding: 14, marginTop: 10, fontSize: "0.9rem", lineHeight: 1.6 }}>
              <p style={{ marginBottom: 8 }}>{dosadJmeno(gen.souhrn, j)}</p>
              {gen.kategorie.map((k, i) => (
                <p key={i} style={{ marginBottom: 8 }}>
                  <strong>{k.nadpis}: </strong>
                  {dosadJmeno(k.text, j)}
                </p>
              ))}
              {gen.zhodnoceniCilu && (
                <p style={{ marginBottom: 8 }}>
                  <strong>Zhodnocení cílů: </strong>
                  {dosadJmeno(gen.zhodnoceniCilu, j)}
                </p>
              )}
            </div>
          </details>

          <p style={{ fontSize: "0.78rem", color: "var(--muted)", marginBottom: 12 }}>
            Pozn.: <code>{"{{Jmeno}}"}</code> v textu se při stažení Wordu nahradí
            skutečným jménem. Ponech ho tam, kde má být jméno.
          </p>

          <Pole label="Shrnutí" value={gen.souhrn} onChange={(v) => setGen({ ...gen, souhrn: v })} />

          {gen.kategorie.map((k, i) => (
            <Pole
              key={i}
              label={k.nadpis}
              value={k.text}
              onChange={(v) => {
                const kat = [...gen.kategorie];
                kat[i] = { ...k, text: v };
                setGen({ ...gen, kategorie: kat });
              }}
            />
          ))}

          {gen.zhodnoceniCilu && (
            <Pole label="Zhodnocení předchozích cílů" value={gen.zhodnoceniCilu} onChange={(v) => setGen({ ...gen, zhodnoceniCilu: v })} />
          )}

          <div style={{ marginBottom: 14 }}>
            <label className="label">Cíle na zlepšení do příštího období</label>
            {gen.cile.map((c, i) => (
              <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                <input
                  className="input"
                  value={c}
                  onChange={(e) => {
                    const cile = [...gen.cile];
                    cile[i] = e.target.value;
                    setGen({ ...gen, cile });
                  }}
                />
                <button className="btn btn-ghost" onClick={() => setGen({ ...gen, cile: gen.cile.filter((_, x) => x !== i) })}>×</button>
              </div>
            ))}
            <button className="btn btn-ghost" onClick={() => setGen({ ...gen, cile: [...gen.cile, ""] })}>+ Přidat cíl</button>
          </div>

          {/* ODMĚNA */}
          <div style={{ background: "#f6f8fb", borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, cursor: "pointer", fontWeight: 600 }}>
              <input type="checkbox" checked={gen.odmena.navrhnout} onChange={(e) => setGen({ ...gen, odmena: { ...gen.odmena, navrhnout: e.target.checked } })} />
              Navrhnout mimořádnou odměnu
            </label>
            <Pole label="Zdůvodnění" value={gen.odmena.zduvodneni} onChange={(v) => setGen({ ...gen, odmena: { ...gen.odmena, zduvodneni: v } })} />
            {gen.odmena.navrhnout && (
              <div style={{ maxWidth: 220 }}>
                <label className="label">Částka (Kč) — doplníš ty</label>
                <input className="input" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="např. 10 000" inputMode="numeric" />
              </div>
            )}
          </div>

          {/* PŘEGENEROVÁNÍ INSTRUKCÍ */}
          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 220 }}
              value={instrukce}
              onChange={(e) => setInstrukce(e.target.value)}
              placeholder='Instrukce, např. „zdůrazni posun v samostatnosti"'
            />
            <button className="btn btn-ghost" onClick={() => generuj(true)} disabled={generuji || !instrukce.trim()}>
              {generuji ? "Upravuji..." : "Přegenerovat"}
            </button>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={stahni}>Stáhnout Word</button>
            <button className="btn btn-ghost" onClick={oznacHotovo}>Označit jako hotové</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Škála 0 (–) a 1 až 5, 1 = nejlepší. Zvýraznění je navy; u "nevyplněno" šedá.
function Skala({
  label,
  value,
  onChange,
  zvyraznit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  zvyraznit?: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
      <span style={{ width: 110, fontSize: "0.82rem", color: zvyraznit ? "var(--navy)" : "var(--muted)", fontWeight: zvyraznit ? 700 : 500 }}>
        {label}
      </span>
      <div style={{ display: "flex", gap: 4 }}>
        {[0, 1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              title={n === 0 ? "nevyplněno" : undefined}
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                border: "1px solid " + (on ? "var(--navy)" : "var(--line)"),
                background: on ? "var(--navy)" : "#fff",
                color: on ? "#fff" : "var(--muted)",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: "0.85rem",
              }}
            >
              {n === 0 ? "–" : n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Pole({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label className="label">{label}</label>
      <textarea className="textarea" value={value} onChange={(e) => onChange(e.target.value)} rows={3} />
    </div>
  );
}
