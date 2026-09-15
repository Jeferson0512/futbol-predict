import { ListChecks } from "lucide-react";
import type { ReactNode } from "react";
import { DayHead, EmptyState, ErrorState, HitMark, Kpi, PageHead, PickChip, SkeletonList } from "../components/ui";
import { useJson } from "../lib/api";
import {
  fmtDay,
  fmtFixed,
  fmtInt,
  fmtRatio,
  fmtTime,
  groupByDay,
  historyPath,
  historyProbs,
  leagueName,
  modelForLeague,
  rankingsPath,
  recIndex,
  type History,
  type HistoryRow,
  type Rankings,
} from "../lib/football";

const OUTCOME_INDEX: Record<string, number> = { H: 0, D: 1, A: 2 };

export function Resultados({ division, isDesktop, picker }: { division: string; isDesktop: boolean; picker?: ReactNode }) {
  // El modelo sale del ranking de la liga. Si el ranking falla se usa el de
  // siempre en vez de dejar la pantalla vacía.
  const rankings = useJson<Rankings>(rankingsPath(division));
  const model = rankings.loading ? null : modelForLeague(rankings.data?.rows);
  const history = useJson<History>(model === null ? null : historyPath(division, model, 120));
  const loading = rankings.loading || history.loading;
  const league = leagueName(division);
  const rows = history.data?.rows ?? [];
  const played = rows.filter((row) => row.hit !== null);
  const pending = rows
    .filter((row) => row.hit === null)
    .sort((a, b) => Date.parse(a.kickoff_utc) - Date.parse(b.kickoff_utc));
  const summary = history.data?.summary;
  // Del más antiguo al más reciente, para leer la racha de izquierda a derecha.
  const streak = played.slice(0, 14).reverse();

  const side =
    streak.length > 0 || pending.length > 0 ? (
      <>
        {streak.length > 0 && <StreakPanel rows={streak} />}
        {pending.length > 0 && (
          <PendingPanel rows={pending} total={summary?.pending ?? pending.length} limit={isDesktop ? 8 : 3} />
        )}
      </>
    ) : null;

  const main = (
    <div className="stack">
      <PageHead
        title="Historial y resultados"
        lede={
          <>
            Cada pronóstico pasado en {league} con el modelo <span className="m ink">{model ?? "…"}</span>, y si acertó
            o falló.
          </>
        }
      />
      {picker}
      {summary && (
        <div className="kpis kpis-4">
          <Kpi
            label="Acierto"
            value={fmtRatio(summary.accuracy)}
            meter={(summary.accuracy ?? 0) * 100}
            sub={`${fmtInt(summary.hits)} / ${fmtInt(summary.evaluated)}`}
            mono
          />
          <Kpi label="RPS medio" value={fmtFixed(summary.avg_rps, 3)} sub="menor es mejor" />
          <Kpi label="Evaluadas" value={fmtInt(summary.evaluated)} sub="partidos jugados" className="hide-mobile" />
          <Kpi label="Pendientes" value={fmtInt(summary.pending)} sub="por jugarse" className="hide-mobile" />
        </div>
      )}
      {!isDesktop && side}
      {loading && <SkeletonList rows={6} height={58} />}
      {history.error && <ErrorState error={history.error} onRetry={history.reload} />}
      {history.data && played.length === 0 && pending.length === 0 && (
        <EmptyState
          icon={ListChecks}
          title="Todavía no hay pronósticos evaluados"
          text={`Cuando se jueguen partidos de ${league} con pronóstico congelado, aparecerán aquí.`}
        />
      )}
      {groupByDay(played, (row) => row.kickoff_utc).map((group) => (
        <section key={group.day} className="day">
          <DayHead day={group.day} count={group.rows.length} />
          {group.rows.map((row) => (
            <ResultRow key={row.match_id} row={row} />
          ))}
        </section>
      ))}
    </div>
  );

  if (!isDesktop) return main;
  return (
    <div className="cols">
      {main}
      <aside className="side">{side}</aside>
    </div>
  );
}

function ResultRow({ row }: { row: HistoryRow }) {
  const probs = historyProbs(row);
  const pickPct = probs[OUTCOME_INDEX[row.predicted_outcome] ?? recIndex(probs)];
  return (
    <div className="card-row res-row">
      <HitMark hit={row.hit === true} />
      <div className="res-main">
        <span className="ellip res-teams">
          {row.home_team} <span className="muted-inline">vs</span> {row.away_team}
        </span>
        <span className="ellip res-sub">
          Pronóstico: <span className="ink">{row.predicted_pick}</span> · <span className="m">{pickPct}%</span>
        </span>
      </div>
      <span className="m res-score">
        {row.home_goals}–{row.away_goals}
      </span>
      <span className={`tag hide-mobile ${row.hit ? "good" : "bad"}`}>{row.hit ? "Acertó" : "Falló"}</span>
    </div>
  );
}

function StreakPanel({ rows }: { rows: HistoryRow[] }) {
  const hits = rows.filter((row) => row.hit).length;
  return (
    <div className="panel pad">
      <span className="eyebrow">Últimos {rows.length} pronósticos</span>
      <div className="big-line">
        <span className="d big-num">{hits}</span>
        <span className="muted-sm">de {rows.length} acertados</span>
      </div>
      <div className="streak">
        {rows.map((row) => (
          <span
            key={row.match_id}
            className={`sq ${row.hit ? "good" : "bad"}`}
            title={`${row.home_team} ${row.home_goals}-${row.away_goals} ${row.away_team}`}
          />
        ))}
      </div>
      <div className="streak-labels">
        <span>más antiguo</span>
        <span>más reciente</span>
      </div>
    </div>
  );
}

function PendingPanel({ rows, total, limit }: { rows: HistoryRow[]; total: number; limit: number }) {
  return (
    <div className="panel list-panel">
      <div className="panel-head">
        <span className="eyebrow">Pendientes</span>
        <span className="tag brand">{fmtInt(total)} por jugar</span>
      </div>
      {rows.slice(0, limit).map((row) => (
        <div key={row.match_id} className="list-row">
          <span className="list-main">
            <span className="ellip list-title">
              {row.home_team} vs {row.away_team}
            </span>
            <span className="m ellip list-sub">
              {fmtDay(row.kickoff_utc)} · {fmtTime(row.kickoff_utc)}
            </span>
          </span>
          <PickChip probs={historyProbs(row)} />
        </div>
      ))}
    </div>
  );
}
