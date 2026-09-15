import type { components } from "../api/generated";

type S = components["schemas"];
export type FixturePredictions = S["FixturePredictionsResponse"];
export type FixtureRow = S["FixturePredictionRowResponse"];
export type History = S["PredictionHistoryResponse"];
export type HistoryRow = S["PredictionHistoryRowResponse"];
export type CalibrationCurve = S["CalibrationCurveResponse"];
export type CalibrationStatus = S["CalibrationStatusResponse"];
export type Rankings = S["ModelRankingResponse"];
export type RankingRow = S["ModelRankingRowResponse"];
export type MatchDetail = S["MatchDetailResponse"];
export type Backtest = S["BacktestResponse"];
export type PredictionStatus = S["PredictionStatusResponse"];

export const LEAGUES: ReadonlyArray<{ code: string; name: string }> = [
  { code: "PER1", name: "Liga 1 Perú" },
  { code: "BRA1", name: "Brasileirão" },
  { code: "ARG1", name: "Liga Argentina" },
  { code: "E0", name: "Premier League" },
  { code: "SP1", name: "LaLiga" },
  { code: "I1", name: "Serie A" },
  { code: "D1", name: "Bundesliga" },
  { code: "F1", name: "Ligue 1" },
];

export const leagueName = (division: string): string => LEAGUES.find((l) => l.code === division)?.name ?? division;

// Modelo para Resultados/Historial: el de menor RPS de la liga entre los que
// siguen pronosticando la temporada en curso. Es la misma regla con la que el
// API recomienda en Próximos cuando el partido no tiene cuotas, así las dos
// pantallas muestran el mismo modelo aunque el ranking cambie de una semana a
// otra (en la Bundesliga `elo_tuned` y `elo_simple` están a 0,00004).
//
// Quedan fuera `market_avg_odds`, que se queda viejo sin cuotas frescas, y los
// modelos ML y `club_elo`, que solo tienen backtest y no pronostican partidos
// nuevos.
const FRESH_MODELS: ReadonlySet<string> = new Set(["elo_tuned", "elo_altitude", "dixon_coles", "elo_simple"]);
const DEFAULT_HISTORY_MODEL = "elo_simple";

export function modelForLeague(rankings: readonly RankingRow[] | undefined): string {
  return rankings?.find((row) => FRESH_MODELS.has(row.model))?.model ?? DEFAULT_HISTORY_MODEL;
}

// Calibración usa el modelo de mercado: es el que tiene más ligas y temporadas evaluadas.
export const CALIBRATION_MODEL = "market_avg_odds";

// El xG viene de Understat, que solo cubre las 5 grandes ligas europeas.
export const XG_DIVISIONS: ReadonlySet<string> = new Set(["E0", "SP1", "I1", "D1", "F1"]);

export const FIXTURES_PATH = "/fixtures/predictions?days=60&limit=400&model=best_available";
export const historyPath = (division: string, model: string, limit: number) =>
  `/predictions/history?model=${model}&divisions=${division}&limit=${limit}`;
export const rankingsPath = (division: string) => `/models/rankings?min_matches=50&divisions=${division}`;

export const OUTCOMES = ["Local", "Empate", "Visita"] as const;
export const OUTCOME_KEYS = ["h", "d", "a"] as const;

/** Probabilidades local/empate/visita en porcentaje entero. */
export type Probs = readonly [number, number, number];

const toPct = (x: number) => Math.round(x * 100);

export function fixtureProbs(row: FixtureRow): Probs | null {
  const p = row.predictions[0];
  return p ? [toPct(p.prob_home), toPct(p.prob_draw), toPct(p.prob_away)] : null;
}

export const historyProbs = (row: HistoryRow): Probs => [toPct(row.prob_home), toPct(row.prob_draw), toPct(row.prob_away)];

export function recIndex(p: Probs): 0 | 1 | 2 {
  const max = Math.max(p[0], p[1], p[2]);
  return p[0] === max ? 0 : p[1] === max ? 1 : 2;
}

export function confLabel(p: Probs): string {
  const m = p[recIndex(p)];
  return m >= 60 ? "Confianza alta" : m >= 45 ? "Confianza media" : "Muy parejo";
}

export function pickText(p: Probs, home: string, away: string): string {
  const i = recIndex(p);
  return i === 0 ? `Gana ${home}` : i === 2 ? `Gana ${away}` : "Empate";
}

/** Titular de la portada con los mismos umbrales que la confianza (60 y 45). */
export function headline(p: Probs, home: string, away: string): string {
  const i = recIndex(p);
  if (i === 1) return `${home} y ${away}, con el empate como resultado más probable`;
  const [fav, other] = i === 0 ? [home, away] : [away, home];
  if (p[i] >= 60) return `${fav} llega como favorito ante ${other}`;
  if (p[i] >= 45) return `${fav} tiene leve ventaja ante ${other}`;
  return `${home} y ${away}: partido parejo`;
}

/** Iniciales para el escudo de reemplazo: "Alianza Lima" → "AL", "ADT" → "ADT". */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]{2,4}$/.test(w));
  if (words.length === 1 && /^[A-Z]{2,4}$/.test(words[0])) return words[0].slice(0, 3);
  const ws = words.length ? words : [name];
  return (ws.length === 1 ? ws[0].slice(0, 2) : ws[0][0] + ws[1][0]).toUpperCase();
}

export const FORM_LABEL: Record<string, string> = { W: "G", D: "E", L: "P" };

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
export const fmtDay = (iso: string) =>
  capitalize(new Date(iso).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "short" }).replace(".", ""));
export const fmtDayShort = (iso: string) =>
  capitalize(new Date(iso).toLocaleDateString("es-PE", { weekday: "short", day: "numeric" }).replace(".", ""));
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" }).replace(".", "");
export const fmtInt = (v: number) => v.toLocaleString("es-PE");
export const fmtRatio = (v: number | null | undefined, digits = 1) => (v == null ? "—" : `${(v * 100).toFixed(digits)}%`);
export const fmtFixed = (v: number | null | undefined, digits: number) => (v == null ? "—" : v.toFixed(digits));

export function groupByDay<T>(rows: readonly T[], kickoff: (row: T) => string): Array<{ day: string; rows: T[] }> {
  const groups: Array<{ day: string; rows: T[] }> = [];
  for (const row of rows) {
    const day = fmtDay(kickoff(row));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}
