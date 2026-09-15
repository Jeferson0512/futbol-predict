import { ChevronLeft, CircleCheck } from "lucide-react";
import { Crest, Donut, ErrorState, FormDots, SkeletonBlock } from "../components/ui";
import { useJson } from "../lib/api";
import {
  OUTCOME_KEYS,
  XG_DIVISIONS,
  confLabel,
  fmtDate,
  fmtDay,
  fmtFixed,
  fmtTime,
  leagueName,
  pickText,
  recIndex,
  type FixtureRow,
  type MatchDetail,
  type Probs,
} from "../lib/football";

const LEGEND = ["Gana local", "Empate", "Gana visita"] as const;
const who = (goals: number, against: number) => (goals > against ? "w" : goals < against ? "l" : "e");

export function Ficha(props: { row: FixtureRow; probs: Probs; onBack?: () => void; backLabel?: string }) {
  const { row, probs, onBack, backLabel } = props;
  const f = row.fixture;
  const detail = useJson<MatchDetail>(f.match_id === null ? null : `/matches/${f.match_id}`);
  const d = detail.data;
  const rec = recIndex(probs);
  const model = row.predictions[0]?.model;
  const compact = Boolean(onBack);

  // Elo siempre; xG solo donde Understat lo publica; cuotas solo si el partido las tiene.
  const stats: Array<{ label: string; value: string }> = [];
  const notes: string[] = [];
  if (d) {
    stats.push({ label: "Elo previo", value: `${fmtFixed(d.home_elo_before, 0)} · ${fmtFixed(d.away_elo_before, 0)}` });
    if (d.home_elo_before === null || d.away_elo_before === null) {
      notes.push("Un equipo sin partidos previos en la liga aún no tiene Elo.");
    } else if (model && model !== "elo_simple") {
      notes.push(`Es el Elo base; el pronóstico de esta liga usa ${model}.`);
    }
    if (XG_DIVISIONS.has(f.division)) {
      stats.push({
        label: "xG últimos 5",
        value: `${fmtFixed(d.xg.home_xg_for_per_match_last_5, 2)} · ${fmtFixed(d.xg.away_xg_for_per_match_last_5, 2)}`,
      });
    }
    if (d.odds_home !== null && d.odds_draw !== null && d.odds_away !== null) {
      stats.push({
        label: "Cuotas 1·X·2",
        value: `${d.odds_home.toFixed(2)} · ${d.odds_draw.toFixed(2)} · ${d.odds_away.toFixed(2)}`,
      });
    }
  }

  return (
    <div className={compact ? "ficha fade" : "panel ficha fade"}>
      {onBack && (
        <button type="button" className="back" onClick={onBack}>
          <ChevronLeft size={20} />
          {backLabel}
        </button>
      )}
      <div className="ficha-meta">
        <span className="eyebrow">{compact ? leagueName(f.division) : "Ficha del partido"}</span>
        <span className="m muted-sm">
          {fmtDay(f.kickoff_utc)} · {fmtTime(f.kickoff_utc)}
        </span>
      </div>

      <div className="matchup">
        <div className="matchup-team">
          <Crest name={f.home_team} size={compact ? 52 : 54} />
          <span className="d matchup-name">{f.home_team}</span>
          <span className="eyebrow">Local</span>
        </div>
        <span className="m matchup-vs">VS</span>
        <div className="matchup-team">
          <Crest name={f.away_team} size={compact ? 52 : 54} />
          <span className="d matchup-name">{f.away_team}</span>
          <span className="eyebrow">Visita</span>
        </div>
      </div>

      <div className="probs-card">
        <Donut probs={probs} size={compact ? 116 : 132} stroke={compact ? 11 : 12} />
        <div className="probs-legend">
          {LEGEND.map((label, i) => (
            <div key={label} className={`lg-row${i === rec ? " on" : ""}`}>
              <span className={`dot ${OUTCOME_KEYS[i]}`} />
              <span>{label}</span>
              <span className="m">{probs[i]}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rec-box">
        <CircleCheck size={24} className={`tone-${rec}`} />
        <div className="rec-text">
          <span className="d rec-title">{pickText(probs, f.home_team, f.away_team)}</span>
          <span className="rec-sub">Recomendado · {confLabel(probs)}</span>
        </div>
      </div>

      {detail.loading && <SkeletonBlock height={200} />}
      {detail.error && <ErrorState error={detail.error} onRetry={detail.reload} compact />}
      {d && (
        <>
          <div className="ficha-block">
            <span className="eyebrow">Forma · últimos 5</span>
            {/* El endpoint entrega la forma del más reciente al más antiguo; se invierte para leerla de izquierda a derecha. */}
            <div className="form-row">
              <span className="ellip">{f.home_team}</span>
              <FormDots form={[...d.home_form].reverse()} />
            </div>
            <div className="form-row">
              <span className="ellip">{f.away_team}</span>
              <FormDots form={[...d.away_form].reverse()} />
            </div>
            <span className="muted-xs">G ganó · E empató · P perdió · el más reciente a la derecha</span>
          </div>

          <div className="ficha-block">
            <span className="eyebrow">Datos del modelo</span>
            <div className="mini-grid" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
              {stats.map((stat) => (
                <div key={stat.label} className="mini">
                  <span>{stat.label}</span>
                  <span className="m">{stat.value}</span>
                </div>
              ))}
            </div>
            {notes.length > 0 && <span className="muted-xs">{notes.join(" ")}</span>}
          </div>

          {d.head_to_head.length > 0 && (
            <div className="ficha-block">
              <span className="eyebrow">Cara a cara</span>
              <div>
                {d.head_to_head.map((h) => (
                  <div key={h.kickoff_utc} className="h2h-row">
                    <span className="m muted-xs hide-mobile">{fmtDate(h.kickoff_utc)}</span>
                    <span className={`ellip right ${who(h.home_goals, h.away_goals)}`}>{h.home_team}</span>
                    <span className="m h2h-score">
                      {h.home_goals}-{h.away_goals}
                    </span>
                    <span className={`ellip ${who(h.away_goals, h.home_goals)}`}>{h.away_team}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {model && (
        <span className="muted-xs">
          Modelo <span className="m">{model}</span>
        </span>
      )}
    </div>
  );
}
