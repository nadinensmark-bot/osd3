// Datové typy sdílené celou aplikací.
// DŮLEŽITÉ: na server ani do AI nikdy nejde jméno zaměstnance, pouze kód (ZAM1...).

export type Pohlavi = "zena" | "muz";

export interface Employee {
  id: string;
  user_id: string;
  kod: string; // ZAM1, ZAM2...
  pozice: string;
  pohlavi: Pohlavi; // kvůli českému skloňování v textu
  nastup: string; // volný text, např. "od 2022" nebo "3 roky"
  aktivni: boolean;
  created_at: string;
}

export interface Settings {
  user_id: string;
  kategorie: string[]; // nadpisy kategorií v hodnocení
  navrhla: string;
  navrhla_funkce: string;
  schvalila: string;
  schvalila_funkce: string;
  misto: string;
}

// Typ dotazníku kola:
//  - "stary": původní rychlý dotazník (6 kategorií, CYGNUS, škála 5 = nejlepší)
//  - "novy": oficiální formulář "Evaluace osobních výkonů" (11 otázek, 1 = nejlepší,
//            sebehodnocení zaměstnance vs. pohled vedoucí)
export type TypKola = "stary" | "novy";

export interface Round {
  id: string;
  user_id: string;
  obdobi: string; // "4Q 2025"
  typ: TypKola;
  created_at: string;
}

// Odpovědi z dotazníku pro jednoho zaměstnance (vstup pro AI).
export interface Answers {
  // rychlé hodnocení 1-5 (0 = nehodnoceno / nehodí se)
  klienti: number;
  cygnus: number;
  tym: number;
  efektivita: number;
  zpetnaVazba: number;
  jazyk: number; // zvládání češtiny / jazyková bariéra
  // ano/ne
  klicovyPracovnik: boolean;
  // štítky chování (rychlý výběr)
  stitky: string[];
  // volitelná poznámka ke každé oblasti
  poznamka: string;
}

// ---- NOVÝ oficiální formulář "Evaluace osobních výkonů zaměstnanců" ----
// Škála 1 = vynikající ... 5 = nepřijatelný (0 = nevyplněno / nehodí se).
export interface OtazkaDvojice {
  self: number; // jak se ohodnotil zaměstnanec v sebehodnocení
  vedouci: number; // jak to vidí vedoucí (máma)
}

export interface AnswersNovy {
  odpovedi: Record<string, OtazkaDvojice>; // klíče q1..q11
  charakteristika: string; // 3 slova, např. ochotný, pilný, spolehlivý
  stiznosti: boolean; // oprávněné stížnosti ANO/NE
  stiznostiDetail: string; // upřesnění stížností
  poznamky: string; // další poznámky (větší rozsah úkolů, supervize apod.)
}

// Otázky oficiálního formuláře. `nepovinna` = jde přeskočit (klienti / vedoucí schopnosti).
export const OTAZKY_NOVY: { key: string; kratky: string; plny: string; nepovinna?: boolean }[] = [
  { key: "q1", kratky: "Plnění pracovních úkolů", plny: "Jak zaměstnanec plní úkoly vyplývající z pracovního zařazení a pracovního profilu?" },
  { key: "q2", kratky: "Týmový hráč, atmosféra", plny: "Přispívá k pozitivní atmosféře na pracovišti a je týmový hráč?" },
  { key: "q3", kratky: "Pracuje bezchybně", plny: "Pracuje zaměstnanec bezchybně?" },
  { key: "q4", kratky: "Pracuje samostatně", plny: "Pracuje zaměstnanec samostatně?" },
  { key: "q5", kratky: "Plní pokyny a termíny", plny: "Plní pokyny nadřízeného a úkoly vždy ve stanoveném termínu?" },
  { key: "q6", kratky: "Chování ke klientům", plny: "Jak se zaměstnanec chová ke klientům?", nepovinna: true },
  { key: "q7", kratky: "Iniciativa", plny: "Je zaměstnanec při své práci iniciativní?" },
  { key: "q8", kratky: "Kreativita", plny: "Je zaměstnanec při své práci kreativní?" },
  { key: "q9", kratky: "Odborné znalosti", plny: "Na jaké úrovni jsou odborné znalosti zaměstnance?" },
  { key: "q10", kratky: "Přijímání změn", plny: "Jak zaměstnanec přijímá změny (pracovních postupů, organizační apod.)?" },
  { key: "q11", kratky: "Vedoucí schopnosti", plny: "Jaké jsou vedoucí schopnosti zaměstnance (jen u vedoucích)?", nepovinna: true },
];

export const SKALA_NOVY: Record<number, string> = {
  0: "nevyplněno",
  1: "vynikající výkon",
  2: "nadprůměrný výkon",
  3: "standardní výkon",
  4: "výkon vyžadující zlepšení",
  5: "nepřijatelný výkon",
};

export function prazdneOdpovediNovy(): AnswersNovy {
  const odpovedi: Record<string, OtazkaDvojice> = {};
  for (const o of OTAZKY_NOVY) odpovedi[o.key] = { self: 0, vedouci: 0 };
  return { odpovedi, charakteristika: "", stiznosti: false, stiznostiDetail: "", poznamky: "" };
}

export function jeAnswersNovy(a: unknown): a is AnswersNovy {
  return !!a && typeof a === "object" && "odpovedi" in (a as object);
}

export interface Odmena {
  navrhnout: boolean;
  zduvodneni: string;
}

// Výstup z AI pro jednoho zaměstnance. Jméno nahrazeno tokeny {{Jmeno}} / {{jmeno}}.
export interface Generated {
  souhrn: string;
  kategorie: { nadpis: string; text: string }[];
  zhodnoceniCilu: string;
  cile: string[];
  odmena: Odmena;
}

export interface Evaluation {
  id: string;
  round_id: string;
  employee_id: string;
  user_id: string;
  answers: Answers;
  generated: Generated | null;
  reward_amount: string | null; // doplní koordinátorka před exportem
  status: "rozpracovano" | "hotovo";
  created_at: string;
}

export const DEFAULT_KATEGORIE = [
  "Individuální přístup ke klientům",
  "Práce v IS CYGNUS II",
  "Klíčový pracovník",
  "Spolupráce v týmu",
  "Efektivita práce",
  "Spokojenost klientů a zpětná vazba",
];

export const STITKY = [
  "chodí včas",
  "bere služby navíc",
  "pracuje nad rámec",
  "spolehlivý/á",
  "iniciativní",
  "potřebuje dohled",
  "zaučuje nové kolegy",
  "flexibilní, zaskakuje",
  "časté absence",
  "jazyková bariéra",
];

export function prazdneOdpovedi(): Answers {
  return {
    klienti: 0,
    cygnus: 0,
    tym: 0,
    efektivita: 0,
    zpetnaVazba: 0,
    jazyk: 0,
    klicovyPracovnik: false,
    stitky: [],
    poznamka: "",
  };
}
