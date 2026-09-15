import { ArrowRight, CalendarDays } from "lucide-react";
import { useMemo } from "react";
import type { Nav } from "../app";
import {
  Crest,
  Donut,
  EmptyState,
  ErrorState,
  HitMark,
  Meter,
  PickChip,
  ProbBar,
  ProbNumbers,
  SkeletonBlock,
  SkeletonList,
} from "../components/ui";
import { useJson, useJsonAll } from "../lib/api";
import {
  FIXTURES_PATH,
  LEAGUES,
  confLabel,
  fixtureProbs,
  fmtDay,
  fmtDayShort,
  fmtRatio,
  fmtTime,
  headline,
  historyPath,
  leagueName,
  modelForLeague,
  rankingsPath,
  recIndex,
  type FixturePredictions,
  type FixtureRow,
  type History,
  type Probs,
  type Rankings,
} from "../lib/football";

const RANKING_PATHS = LEAGUES.map((league) => rankingsPath(league.code));
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type Pick = { row: FixtureRow; probs: Probs; id: number; top: number; at: number };

export function Inicio({ nav, isDesktop }: { nav: Nav; isDesktop: boolean }) {
  const fixtures = useJson<FixturePredictions>(FIXTURES_PATH);
  const rankings = useJsonAll<Rankings>(RANKING_PATHS);
  // El historial de cada liga es el de su modelo fresco, que sale de su ranking:
  // así el acierto de la portada coincide con el de Resultados.
  const historyPaths = useMemo(
    () =>
      rankings.loading
        ? null
        : LEAGUES.map((league, i) => historyPath(league.code, modelForLeague(rankings.data?.[i]?.rows), 80)),
    [rankings.loading, rankings.data],
  );
  const histories = useJsonAll<History>(historyPaths);

  // El destacado sale de la semana que viene; si no hay partidos en 7 días,
  // de todo lo próximo. Orden: más confianza primero y, a igual confianza, el más cercano.
  const { pool, inWeek, counts } = useMemo(() => {
    const now = Date.now();
    const byLeague = new Map<string, number>();
    const scored: Pick[] = [];
    for (const row of fixtures.data?.rows ?? []) {
      byLeague.set(row.fixture.division, (byLeague.get(row.fixture.division) ?? 0) + 1);
      const probs = fixtureProbs(row);
      const id = row.fixture.match_id;
      const at = Date.parse(row.fixture.kickoff_utc);
      if (probs && id !== null && at >= now - 2 * HOUR_MS) {
        scored.push({ row, probs, id, top: probs[recIndex(probs)], at });
      }
    }
    const week = scored.filter((pick) => pick.at <= now + 7 * DAY_MS);
    const ranked = (week.length ? week : scored).sort((a, b) => b.top - a.top || a.at - b.at);
    return { pool: ranked, inWeek: week.length > 0, counts: byLeague };
  }, [fixtures.data]);

  const recent = useMemo(() => {
    const now = Date.now();
    const played = (histories.data ?? []).flatMap((history, i) =>
      history.rows.filter((row) => row.hit !== null).map((row) => ({ row, league: LEAGUES[i].name })),
    );
    played.sort((a, b) => Date.parse(b.row.kickoff_utc) - Date.parse(a.row.kickoff_utc));
    const week = played.filter((item) => Date.parse(item.row.kickoff_utc) >= now - 7 * DAY_MS);
    return { rows: played.slice(0, 6), hits: week.filter((item) => item.row.hit).length, total: week.length };
  }, [histories.data]);

  const open = (pick: Pick) => nav.openMatch(pick.row.fixture.division, pick.id);
  const featured = pool[0];

  let hero;
  if (fixtures.error) hero = <ErrorState error={fixtures.error} onRetry={fixtures.reload} />;
  else if (featured) {
    hero = <Hero pick={featured} count={pool.length} inWeek={inWeek} isDesktop={isDesktop} onOpen={() => open(featured)} />;
  } else if (fixtures.loading) hero = <SkeletonBlock height={isDesktop ? 340 : 300} />;
  else {
    hero = (
      <EmptyState
        icon={CalendarDays}
        title="No hay partidos próximos cargados"
        text="Se llenan cuando se publica la próxima jornada. El job semanal los trae."
      />
    );
  }

  const leagues = (
    <>
      <div className="section-head">
        <span className="eyebrow">Las 8 ligas</span>
        <span className="muted-sm hide-mobile">Elige una para ver su próxima jornada</span>
      </div>
      <div className="league-grid">
        {LEAGUES.map((league, i) => {
          const summary = histories.data?.[i]?.summary;
          const champion = rankings.data?.[i]?.rows.find((r) => r.is_champion)?.model;
          const count = <span className="m lcard-count">{counts.get(league.code) ?? 0} partidos</span>;
          return (
            <button key={league.code} type="button" className="lcard" onClick={() => nav.openLeague(league.code)}>
              <span className="lcard-top">
                <span className="ellip lcard-name">{league.name}</span>
                {isDesktop && count}
              </span>
              {isDesktop && <span className="m ellip lcard-champ">{champion ?? "—"}</span>}
              <span className="lcard-acc">
                <span className="d">{fmtRatio(summary?.accuracy)}</span>
                {isDesktop ? <span className="muted-xs">acierto</span> : count}
              </span>
              <Meter value={(summary?.accuracy ?? 0) * 100} />
            </button>
          );
        })}
      </div>
    </>
  );

  const safest = (
    <div className="panel list-panel">
      <div className="panel-head">
        <span className="eyebrow">{inWeek ? "Lo más seguro de la semana" : "Lo más seguro que viene"}</span>
        <span className="m muted-xs">8 ligas</span>
      </div>
      {fixtures.loading && <SkeletonList rows={5} height={52} />}
      {pool.slice(0, 5).map((pick, i) => (
        <button key={pick.id} type="button" className="list-row safe-row" onClick={() => open(pick)}>
          <span className="m muted-sm">{i + 1}</span>
          <span className="list-main">
            <span className="ellip list-title">
              {pick.row.fixture.home_team} vs {pick.row.fixture.away_team}
            </span>
            <span className="ellip list-sub">
              {leagueName(pick.row.fixture.division)} · {fmtDayShort(pick.row.fixture.kickoff_utc)} · {fmtTime(pick.row.fixture.kickoff_utc)}
            </span>
          </span>
          <PickChip probs={pick.probs} />
        </button>
      ))}
    </div>
  );

  const results = (
    <div className="panel list-panel">
      <div className="panel-head">
        <span className="eyebrow">Últimos resultados</span>
        {recent.total > 0 && (
          <span className="muted-xs">
            <span className="m ink">
              {recent.hits} de {recent.total}
            </span>{" "}
            aciertos · 7 días
          </span>
        )}
      </div>
      {recent.total > 0 && <Meter value={(recent.hits / recent.total) * 100} />}
      {(rankings.loading || histories.loading) && <SkeletonList rows={6} height={48} />}
      {histories.error && <ErrorState error={histories.error} onRetry={histories.reload} compact />}
      {recent.rows.map(({ row, league }) => (
        <div key={row.match_id} className="list-row recent-row">
          <HitMark hit={row.hit === true} size={26} />
          <span className="list-main">
            <span className="ellip list-title">
              {row.home_team}{" "}
              <span className="m">
                {row.home_goals}–{row.away_goals}
              </span>{" "}
              {row.away_team}
            </span>
            <span className="ellip list-sub">
              {league} · {fmtDayShort(row.kickoff_utc)} · dijo {row.predicted_pick}
            </span>
          </span>
        </div>
      ))}
    </div>
  );

  if (isDesktop) {
    return (
      <div className="cols">
        <div className="stack">
          {hero}
          {leagues}
        </div>
        <aside className="side">
          {safest}
          {results}
        </aside>
      </div>
    );
  }
  return (
    <div className="stack">
      {hero}
      {safest}
      {leagues}
      {results}
    </div>
  );
}

function Hero(props: { pick: Pick; count: number; inWeek: boolean; isDesktop: boolean; onOpen: () => void }) {
  const { pick, count, inWeek, isDesktop, onOpen } = props;
  const f = pick.row.fixture;
  const model = pick.row.predictions[0]?.model;
  const eyebrow = !isDesktop
    ? "Destacado de la semana"
    : inWeek
      ? `Destacado de la semana · mayor confianza entre ${count} partidos`
      : "Destacado · mayor confianza entre los próximos partidos";
  return (
    <div className="panel hero fade">
      <span className="eyebrow hero-eyebrow">
        <span className="live-dot" />
        {eyebrow}
      </span>
      <h1 className="d hero-title">{headline(pick.probs, f.home_team, f.away_team)}</h1>
      <div className="hero-meta">
        <span className="tag brand">{leagueName(f.division)}</span>
        <span className="m muted-sm">
          {isDesktop ? fmtDay(f.kickoff_utc) : fmtDayShort(f.kickoff_utc)} · {fmtTime(f.kickoff_utc)}
        </span>
        {isDesktop && model && (
          <span className="muted-sm">
            · modelo <span className="m">{model}</span>
          </span>
        )}
      </div>
      <div className="hero-bars">
        <ProbNumbers probs={pick.probs} labels />
        <ProbBar probs={pick.probs} height={isDesktop ? 10 : 8} />
      </div>
      <div className="hero-actions">
        <button type="button" className="btn" onClick={onOpen}>
          Ver ficha del partido
          <ArrowRight size={16} />
        </button>
        {isDesktop && <span className="muted-sm">{confLabel(pick.probs)}</span>}
      </div>
      <div className="hero-art" aria-hidden="true">
        <span className="pitch-line" />
        <span className="pitch-circle" />
        <div className="hero-donut">
          <Donut probs={pick.probs} size={isDesktop ? 170 : 96} stroke={isDesktop ? 14 : 9} />
          {isDesktop && (
            <div className="hero-crests">
              <Crest name={f.home_team} />
              <span className="m muted-xs">VS</span>
              <Crest name={f.away_team} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
