import { Crown, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState, ErrorState, PageHead, SkeletonList } from "../components/ui";
import { useJson } from "../lib/api";
import { fmtRatio, leagueName, rankingsPath, type RankingRow, type Rankings } from "../lib/football";

export function Modelos({ division, isDesktop, picker }: { division: string; isDesktop: boolean; picker?: ReactNode }) {
  const rankings = useJson<Rankings>(rankingsPath(division));
  const league = leagueName(division);
  const rows = rankings.data?.rows ?? [];
  const best = rows.length ? Math.min(...rows.map((row) => row.weighted_rps)) : 0;
  const champion = rows.find((row) => row.is_champion) ?? rows[0];

  const main = (
    <div className="stack">
      <PageHead
        title="¿Qué modelo predice mejor?"
        lede={`Ranking por RPS en ${league} (menor es mejor). El campeón es el que usa la app para pronosticar.`}
      />
      {picker}
      {rankings.loading && <SkeletonList rows={5} height={60} />}
      {rankings.error && <ErrorState error={rankings.error} onRetry={rankings.reload} />}
      {rankings.data && rows.length === 0 && (
        <EmptyState
          icon={Trophy}
          title={`Aún no hay ranking para ${league}`}
          text="Un modelo entra al ranking cuando tiene al menos 50 partidos evaluados."
        />
      )}
      {rows.length > 0 && (
        <div className="rank-list">
          <div className="rank-row rank-head">
            <span className="eyebrow">#</span>
            <span className="eyebrow">Modelo</span>
            <span className="eyebrow hide-mobile">Precisión relativa</span>
            <span className="eyebrow right">RPS</span>
            <span className="eyebrow right">Acierto</span>
          </div>
          {rows.map((row, i) => (
            <div key={row.model} className={`card-row rank-row${row.is_champion ? " champ" : ""}`}>
              <span className="m muted-sm">{i + 1}</span>
              <div className="rank-name">
                <span className="rank-title">
                  <span className="m ellip">{row.model}</span>
                  {row.is_champion && (
                    <span className="tag gold">
                      <Crown size={12} strokeWidth={2.2} />
                      Campeón
                    </span>
                  )}
                  {row.model === "market_avg_odds" && <span className="tag brand hide-mobile">Mercado</span>}
                </span>
                <span className="rank-algo ellip">{row.algorithm}</span>
              </div>
              <span className={`mbar hide-mobile${row.is_champion ? " champ" : ""}`}>
                <span style={{ width: `${Math.round((best / row.weighted_rps) * 100)}%` }} />
              </span>
              <span className="m right strong">{row.weighted_rps.toFixed(4)}</span>
              <span className="m right muted-sm">{fmtRatio(row.weighted_accuracy)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const side = champion ? <ChampionPanels rows={rows} champion={champion} league={league} /> : null;
  if (!isDesktop) {
    return (
      <div className="stack">
        {main}
        {side}
      </div>
    );
  }
  return (
    <div className="cols">
      {main}
      <aside className="side">{side}</aside>
    </div>
  );
}

function ChampionPanels({ rows, champion, league }: { rows: RankingRow[]; champion: RankingRow; league: string }) {
  const rival = rows.find((row) => row.model !== champion.model);
  const baseline = rows.find((row) => row.model === "always_home");
  let note: string | null = null;
  if (rival) {
    const gap = Math.abs(rival.weighted_rps - champion.weighted_rps).toFixed(4);
    note =
      rival.weighted_rps >= champion.weighted_rps
        ? `Supera a ${rival.model} por ${gap} de RPS.`
        : `${rival.model} queda a ${gap} de RPS.`;
  }
  return (
    <>
      <div className="panel pad">
        <span className="eyebrow">Campeón en {league}</span>
        <span className="champ-model">
          <span className="champ-icon">
            <Trophy size={22} />
          </span>
          <span className="m ellip">{champion.model}</span>
        </span>
        <div className="champ-stats">
          <div className="champ-stat">
            <span>RPS</span>
            <span className="d">{champion.weighted_rps.toFixed(4)}</span>
          </div>
          <div className="champ-stat">
            <span>Acierto</span>
            <span className="d">{fmtRatio(champion.weighted_accuracy)}</span>
          </div>
        </div>
        {note && <span className="muted-sm">{note}</span>}
      </div>
      <div className="panel pad">
        <span className="eyebrow">¿Qué es el RPS?</span>
        <p className="body-text">
          Mide qué tan lejos quedó la probabilidad del resultado real, sabiendo que el empate está “entre” ganar y perder. 0
          sería perfecto.
        </p>
        {baseline && (
          <p className="muted-sm">
            Como referencia, decir siempre “gana el local” da {baseline.weighted_rps.toFixed(3)} en esta liga.
          </p>
        )}
      </div>
    </>
  );
}
