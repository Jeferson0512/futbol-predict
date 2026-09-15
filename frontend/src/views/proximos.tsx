import { CalendarDays, ListChecks, Trophy } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import type { Nav } from "../app";
import {
  Crest,
  DayHead,
  EmptyState,
  ErrorState,
  Meter,
  PageHead,
  PickChip,
  ProbBar,
  ProbNumbers,
  SkeletonBlock,
  SkeletonList,
} from "../components/ui";
import { useJson } from "../lib/api";
import {
  FIXTURES_PATH,
  confLabel,
  fixtureProbs,
  fmtFixed,
  fmtInt,
  fmtRatio,
  fmtTime,
  groupByDay,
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
import { Ficha } from "./ficha";

type Scored = { row: FixtureRow; probs: Probs };

export function Proximos(props: {
  division: string;
  isDesktop: boolean;
  matchId: number | null;
  onSelect: (matchId: number | null) => void;
  nav: Nav;
  picker?: ReactNode;
}) {
  const { division, isDesktop, matchId, onSelect, nav, picker } = props;
  const fixtures = useJson<FixturePredictions>(FIXTURES_PATH);
  const rankings = useJson<Rankings>(rankingsPath(division));
  const historyModel = rankings.loading ? null : modelForLeague(rankings.data?.rows);
  const history = useJson<History>(historyModel === null ? null : historyPath(division, historyModel, 1));
  const league = leagueName(division);

  const rows = useMemo<Scored[]>(
    () =>
      (fixtures.data?.rows ?? [])
        .filter((row) => row.fixture.division === division)
        .flatMap((row) => {
          const probs = fixtureProbs(row);
          return probs ? [{ row, probs }] : [];
        })
        .sort((a, b) => Date.parse(a.row.fixture.kickoff_utc) - Date.parse(b.row.fixture.kickoff_utc)),
    [fixtures.data, division],
  );
  const selected = rows.find((r) => r.row.fixture.match_id === matchId) ?? (isDesktop ? rows[0] : undefined);

  if (!isDesktop && matchId !== null) {
    if (selected) {
      return <Ficha row={selected.row} probs={selected.probs} onBack={() => onSelect(null)} backLabel="Próxima jornada" />;
    }
    if (fixtures.loading) return <SkeletonBlock height={420} />;
  }

  const summary = history.data?.summary;
  const champion = rankings.data?.rows.find((r) => r.is_champion)?.model;

  const list = (
    <div className="stack">
      <PageHead
        title="Próxima jornada"
        lede={
          <>
            {league} · <b>{rows.length}</b> partidos en los próximos 60 días. Elige uno para ver su ficha.
          </>
        }
        aside={isDesktop ? <Legend /> : undefined}
      />
      {picker}
      <div className="panel strip">
        <div>
          <span className="eyebrow">Modelo campeón</span>
          <span className="strip-model">
            <Trophy size={17} className="gold" />
            <span className="m ellip">{champion ?? "—"}</span>
          </span>
        </div>
        <div>
          <span className="eyebrow">Acierto histórico</span>
          <span className="strip-val">
            <span className="d">{fmtRatio(summary?.accuracy)}</span>
            {summary && (
              <span className="m strip-sub hide-mobile">
                {fmtInt(summary.hits)} / {fmtInt(summary.evaluated)}
              </span>
            )}
          </span>
          <Meter value={(summary?.accuracy ?? 0) * 100} />
        </div>
        <div className="hide-mobile">
          <span className="eyebrow">RPS medio</span>
          <span className="strip-val">
            <span className="d">{fmtFixed(summary?.avg_rps, 3)}</span>
            <span className="strip-sub">menor es mejor</span>
          </span>
        </div>
      </div>

      {fixtures.loading && <SkeletonList />}
      {fixtures.error && <ErrorState error={fixtures.error} onRetry={fixtures.reload} />}
      {fixtures.data && rows.length === 0 && (
        <EmptyState
          icon={CalendarDays}
          title={`Aún no hay partidos de ${league}`}
          text="Se cargan cuando se publica la próxima jornada. El job semanal los trae."
        >
          <button type="button" className="btn" onClick={() => nav.go("resultados")}>
            <ListChecks size={16} />
            Ver resultados
          </button>
          <button type="button" className="ghost" onClick={() => nav.go("inicio")}>
            Ir a Inicio
          </button>
        </EmptyState>
      )}

      {groupByDay(rows, (r) => r.row.fixture.kickoff_utc).map((group) => (
        <section key={group.day} className="day">
          <DayHead day={group.day} count={group.rows.length} />
          {group.rows.map(({ row, probs }) => {
            const id = row.fixture.match_id;
            const key = id ?? `${row.fixture.home_team}-${row.fixture.kickoff_utc}`;
            const onOpen = id === null ? undefined : () => onSelect(id);
            return isDesktop ? (
              <MatchRow key={key} row={row} probs={probs} selected={selected?.row === row} onOpen={onOpen} />
            ) : (
              <MatchCard key={key} row={row} probs={probs} onOpen={onOpen} />
            );
          })}
        </section>
      ))}
    </div>
  );

  if (!isDesktop) return list;
  return (
    <div className="cols">
      {list}
      <aside className="side">
        {selected ? (
          <Ficha key={selected.row.fixture.match_id ?? selected.row.fixture.kickoff_utc} row={selected.row} probs={selected.probs} />
        ) : (
          fixtures.loading && <SkeletonBlock height={560} />
        )}
      </aside>
    </div>
  );
}

function Legend() {
  return (
    <span className="legend">
      <span>
        <span className="dot h" />
        Local
      </span>
      <span>
        <span className="dot d" />
        Empate
      </span>
      <span>
        <span className="dot a" />
        Visita
      </span>
    </span>
  );
}

function MatchRow(props: { row: FixtureRow; probs: Probs; selected: boolean; onOpen?: () => void }) {
  const { row, probs, selected, onOpen } = props;
  const f = row.fixture;
  return (
    <button type="button" className={`match-row${selected ? " on" : ""}`} onClick={onOpen} disabled={!onOpen} aria-pressed={selected}>
      <span className="m match-time">{fmtTime(f.kickoff_utc)}</span>
      <span className="team home">
        <span className="ellip">{f.home_team}</span>
        <Crest name={f.home_team} />
      </span>
      <span className="match-probs">
        <ProbNumbers probs={probs} />
        <ProbBar probs={probs} />
      </span>
      <span className="team away">
        <Crest name={f.away_team} />
        <span className="ellip">{f.away_team}</span>
      </span>
      <span className="match-pick">
        <PickChip probs={probs} />
        <span className="match-conf">{confLabel(probs)}</span>
      </span>
    </button>
  );
}

function MatchCard({ row, probs, onOpen }: { row: FixtureRow; probs: Probs; onOpen?: () => void }) {
  const f = row.fixture;
  const rec = recIndex(probs);
  return (
    <button type="button" className="mcard" onClick={onOpen} disabled={!onOpen}>
      <span className="mcard-top">
        <span className="m mcard-meta">
          {fmtTime(f.kickoff_utc)} · {confLabel(probs)}
        </span>
        <PickChip probs={probs} />
      </span>
      <span className="mcard-team">
        <Crest name={f.home_team} size={30} />
        <span className="ellip">{f.home_team}</span>
        <span className={`pv m${rec === 0 ? " on" : ""}`}>{probs[0]}%</span>
      </span>
      <span className="mcard-team">
        <Crest name={f.away_team} size={30} />
        <span className="ellip">{f.away_team}</span>
        <span className={`pv m${rec === 2 ? " on" : ""}`}>{probs[2]}%</span>
      </span>
      <span className="mcard-bottom">
        <ProbBar probs={probs} height={6} />
        <span className="mcard-draw">
          Empate <span className="m">{probs[1]}%</span>
        </span>
      </span>
    </button>
  );
}
