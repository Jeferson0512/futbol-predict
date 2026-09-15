import { useMemo, useState } from "react";
import { ErrorState, Kpi, PageHead, SegControl, SkeletonBlock, SkeletonList } from "../components/ui";
import { useJson } from "../lib/api";
import {
  fmtInt,
  fmtRatio,
  leagueName,
  type Backtest,
  type CalibrationStatus,
  type FixturePredictions,
  type PredictionStatus,
  type RankingRow,
} from "../lib/football";

type Scope = "e0" | "big5";
type CalibrationRow = CalibrationStatus["rows"][number];
type Versus = { key: string; n: number; market: number; elo: number };

const SCOPES: ReadonlyArray<readonly [Scope, string]> = [
  ["e0", "Premier 25/26"],
  ["big5", "Big-5 · 10 temporadas"],
];
const BACKTEST_PATHS: Record<Scope, string> = {
  e0: "/backtests/db/football-data-uk?season=2526&division=E0",
  big5: "/backtests/db/big-five?start_season=1617&end_season=2526",
};

/** RPS de mercado frente a Elo por grupo del backtest (temporada o liga). */
function versus(data: Backtest | null, groupType: "season" | "division"): Versus[] {
  return (data?.breakdowns ?? [])
    .filter((group) => group.group_type === groupType)
    .flatMap((group) => {
      const market = group.metrics.find((m) => m.model === "market_avg_odds");
      const elo = group.metrics.find((m) => m.model === "elo_simple");
      return market && elo ? [{ key: group.group_key, n: group.n_matches, market: market.rps, elo: elo.rps }] : [];
    });
}

const seasonLabel = (key: string) => (key.length === 4 ? `${key.slice(0, 2)}/${key.slice(2)}` : key);

export function Analitico({ isDesktop }: { isDesktop: boolean }) {
  const [scope, setScope] = useState<Scope>("big5");
  const backtest = useJson<Backtest>(BACKTEST_PATHS[scope]);
  const big5 = useJson<Backtest>(BACKTEST_PATHS.big5);
  const status = useJson<PredictionStatus>("/predictions/status");
  const calibration = useJson<CalibrationStatus>("/calibration/status?bins=10");
  const champion = useJson<RankingRow>("/models/champion");
  const soon = useJson<FixturePredictions>("/fixtures/predictions?days=21&limit=400&model=best_available");

  const metrics = backtest.data?.metrics ?? [];
  const best = metrics.reduce<(typeof metrics)[number] | null>((acc, m) => (acc === null || m.rps < acc.rps ? m : acc), null);
  const statusRows = status.data?.rows ?? [];
  const totalPredictions = statusRows.reduce((acc, row) => acc + row.predictions, 0);
  const totalEvaluated = statusRows.reduce((acc, row) => acc + row.evaluated, 0);
  const calibRows = useMemo(
    () =>
      (calibration.data?.rows ?? [])
        .filter((row): row is CalibrationRow & { calibration_error: number } => row.calibration_error !== null)
        .sort((a, b) => a.calibration_error - b.calibration_error),
    [calibration.data],
  );
  const seasons = useMemo(() => versus(big5.data, "season"), [big5.data]);
  const divisions = useMemo(() => versus(big5.data, "division").sort((a, b) => a.elo - a.market - (b.elo - b.market)), [big5.data]);
  const maxGap = Math.max(...divisions.map((d) => Math.abs(d.elo - d.market)), 0.0001);
  const marketWins = seasons.filter((s) => s.market < s.elo).length;

  const main = (
    <div className="stack">
      <PageHead
        title="Panel analítico"
        lede="Backtests contra football-data.co.uk, predicciones guardadas y calibración de cada modelo."
        aside={<SegControl label="Alcance del backtest" value={scope} options={SCOPES} onChange={setScope} />}
      />
      <div className="kpis kpis-5">
        <Kpi label="Mejor RPS" value={best ? best.rps.toFixed(4) : "—"} sub={best?.model} mono />
        <Kpi label="Campeón en BD" value={champion.data ? champion.data.weighted_rps.toFixed(4) : "—"} sub={champion.data?.model} mono />
        <Kpi
          label="Predicciones"
          value={status.data ? fmtInt(totalPredictions) : "—"}
          sub={status.data ? `${fmtInt(totalEvaluated)} evaluadas` : undefined}
          mono
        />
        <Kpi
          label="Próximos 21 días"
          value={soon.data ? fmtInt(soon.data.rows.length) : "—"}
          sub="partidos con pronóstico"
          className="hide-mobile"
        />
        <Kpi
          label="Mejor calibración"
          value={calibRows[0] ? calibRows[0].calibration_error.toFixed(4) : "—"}
          sub={calibRows[0]?.model}
          mono
        />
      </div>

      <div className="panel list-panel">
        <div className="panel-head">
          <span className="eyebrow">Backtest · {SCOPES.find(([key]) => key === scope)?.[1]}</span>
          {backtest.data && (
            <span className="m muted-xs hide-mobile">
              {fmtInt(backtest.data.n_matches)} partidos · {backtest.data.source}
            </span>
          )}
        </div>
        {backtest.loading && <SkeletonList rows={4} height={44} />}
        {backtest.error && <ErrorState error={backtest.error} onRetry={backtest.reload} compact />}
        {metrics.length > 0 && (
          <>
            <div className="trow bt-row thead">
              <span className="eyebrow">Modelo</span>
              <span className="eyebrow hide-mobile">Precisión relativa</span>
              <span className="eyebrow right">RPS</span>
              <span className="eyebrow right hide-mobile">Log-loss</span>
              <span className="eyebrow right hide-mobile">Brier</span>
              <span className="eyebrow right">Acierto</span>
            </div>
            {metrics.map((m) => (
              <div key={m.model} className="trow bt-row">
                <span className="m ellip strong">{m.model}</span>
                <span className={`mbar hide-mobile${m === best ? " champ" : ""}`}>
                  <span style={{ width: `${best ? Math.round((best.rps / m.rps) * 100) : 0}%` }} />
                </span>
                <span className="m right strong">{m.rps.toFixed(4)}</span>
                <span className="m right muted-sm hide-mobile">{m.log_loss.toFixed(4)}</span>
                <span className="m right muted-sm hide-mobile">{m.brier.toFixed(4)}</span>
                <span className="m right">{fmtRatio(m.accuracy)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="panel list-panel">
        <div className="panel-head">
          <span className="eyebrow">Predicciones guardadas por modelo</span>
          {status.data && <span className="m muted-xs hide-mobile">{fmtInt(totalPredictions)} en total</span>}
        </div>
        {status.loading && <SkeletonList rows={5} height={40} />}
        {status.error && <ErrorState error={status.error} onRetry={status.reload} compact />}
        {statusRows.length > 0 && (
          <>
            <div className="trow pred-row thead">
              <span className="eyebrow">Modelo</span>
              <span className="eyebrow right">Predicciones</span>
              <span className="eyebrow right hide-mobile">Evaluadas</span>
              <span className="eyebrow right">RPS medio</span>
            </div>
            {statusRows.map((row) => (
              <div key={`${row.model}-${row.feature_set_version}`} className="trow pred-row">
                <span className="m ellip">{row.model}</span>
                <span className="m right">{fmtInt(row.predictions)}</span>
                <span className="m right muted-sm hide-mobile">{fmtInt(row.evaluated)}</span>
                <span className="m right strong">{row.avg_rps === null ? "—" : row.avg_rps.toFixed(4)}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );

  const side = (
    <>
      <div className="panel pad">
        <div className="panel-head">
          <span className="eyebrow">RPS por temporada · Big-5</span>
          <span className="chart-legend">
            <span>
              <span className="legend-line" />
              mercado
            </span>
            <span>
              <span className="legend-line elo" />
              elo_simple
            </span>
          </span>
        </div>
        {big5.loading && <SkeletonBlock height={200} />}
        {big5.error && <ErrorState error={big5.error} onRetry={big5.reload} compact />}
        {seasons.length > 1 && (
          <>
            <SeasonChart seasons={seasons} />
            <span className="muted-sm">
              El mercado tiene mejor RPS que Elo en {marketWins} de {seasons.length} temporadas.
            </span>
          </>
        )}
      </div>

      {divisions.length > 0 && (
        <div className="panel list-panel">
          <span className="eyebrow">Cuánto le falta a Elo para igualar al mercado</span>
          <span className="muted-sm panel-note">Diferencia de RPS por liga. Más corta, Elo más cerca.</span>
          {divisions.map((d) => {
            const gap = d.elo - d.market;
            return (
              <div key={d.key} className="trow gap-row">
                <span className="ellip strong">{leagueName(d.key)}</span>
                <span className={`gbar${gap < 0 ? " ahead" : ""}`}>
                  <span style={{ width: `${Math.round((Math.abs(gap) / maxGap) * 100)}%` }} />
                </span>
                <span className="m right">
                  {gap >= 0 ? "+" : "−"}
                  {Math.abs(gap).toFixed(4)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {calibRows.length > 0 && (
        <div className="panel list-panel">
          <div className="panel-head">
            <span className="eyebrow">Calibración · error medio por modelo</span>
          </div>
          {calibRows.slice(0, 5).map((row, i) => (
            <div key={row.model} className="trow calib-row">
              <span className="m ellip">{row.model}</span>
              <span className={`mbar${i === 0 ? " champ" : ""}`}>
                <span style={{ width: `${Math.round((calibRows[0].calibration_error / row.calibration_error) * 100)}%` }} />
              </span>
              <span className="m right">{row.calibration_error.toFixed(4)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );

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

function SeasonChart({ seasons }: { seasons: Versus[] }) {
  const W = 398;
  const H = 200;
  const X0 = 52;
  const X1 = 388;
  const YB = 170;
  const YT = 12;
  const values = seasons.flatMap((s) => [s.market, s.elo]);
  // Ejes en centésimas de RPS para que las marcas sean redondas (0.180, 0.190...).
  const lo = Math.floor((Math.min(...values) - 0.001) * 100);
  const hi = Math.ceil((Math.max(...values) + 0.001) * 100);
  const ticks = Array.from({ length: hi - lo + 1 }, (_, k) => (lo + k) / 100);
  const x = (i: number) => X0 + (i * (X1 - X0)) / (seasons.length - 1);
  const y = (v: number) => YB - ((v * 100 - lo) / (hi - lo)) * (YB - YT);
  const line = (key: "market" | "elo") => seasons.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(s[key]).toFixed(1)}`).join("");
  const labelled = [...new Set([0, Math.floor((seasons.length - 1) / 2), seasons.length - 1])];
  return (
    <svg className="season-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="RPS por temporada: mercado frente a Elo">
      {ticks.map((t) => (
        <g key={t}>
          <path className="cgrid" d={`M${X0} ${y(t).toFixed(1)}H${X1}`} />
          <text className="tick ty" x={X0 - 8} y={y(t) + 4}>
            {t.toFixed(3)}
          </text>
        </g>
      ))}
      <path className="aline elo" d={line("elo")} />
      <path className="aline mkt" d={line("market")} />
      {seasons.map((s, i) => (
        <circle key={s.key} className="apt" cx={x(i)} cy={y(s.market)} r={3.5}>
          <title>{`${seasonLabel(s.key)}: mercado ${s.market.toFixed(4)} · Elo ${s.elo.toFixed(4)} · ${fmtInt(s.n)} partidos`}</title>
        </circle>
      ))}
      {labelled.map((i) => (
        <text key={i} className={`tick ${i === 0 ? "ts" : i === seasons.length - 1 ? "ty" : "tx"}`} x={x(i)} y={H - 6}>
          {seasonLabel(seasons[i].key)}
        </text>
      ))}
    </svg>
  );
}
