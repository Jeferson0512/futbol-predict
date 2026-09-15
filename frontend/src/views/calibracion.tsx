import { ArrowUp, Target } from "lucide-react";
import { useMemo } from "react";
import { EmptyState, ErrorState, PageHead, SkeletonBlock } from "../components/ui";
import { useJson } from "../lib/api";
import { CALIBRATION_MODEL, fmtInt, type CalibrationCurve } from "../lib/football";

type Point = { x: number; y: number; n: number };

export function Calibracion({ isDesktop }: { isDesktop: boolean }) {
  const curve = useJson<CalibrationCurve>(`/calibration/curves?bins=10&model=${CALIBRATION_MODEL}`);

  // La API da un punto por resultado (local, empate, visita) y bin; se juntan
  // por bin ponderando por la cantidad de predicciones.
  const points = useMemo<Point[]>(() => {
    const byBin = new Map<number, { pred: number; obs: number; n: number }>();
    for (const row of curve.data?.rows ?? []) {
      const bin = byBin.get(row.bin_index) ?? { pred: 0, obs: 0, n: 0 };
      bin.pred += row.avg_predicted_probability * row.n_predictions;
      bin.obs += row.observed_frequency * row.n_predictions;
      bin.n += row.n_predictions;
      byBin.set(row.bin_index, bin);
    }
    return [...byBin.values()]
      .filter((bin) => bin.n > 0)
      .map((bin) => ({ x: bin.pred / bin.n, y: bin.obs / bin.n, n: bin.n }))
      .sort((a, b) => a.x - b.x);
  }, [curve.data]);

  const error = points.length ? (points.reduce((acc, p) => acc + Math.abs(p.x - p.y), 0) / points.length) * 100 : 0;
  const total = points.reduce((acc, p) => acc + p.n, 0);

  const main = (
    <div className="stack">
      <PageHead
        title="¿Son honestas las probabilidades?"
        lede="Cuando el modelo dice “60%”, ¿pasa de verdad cerca del 60% de las veces? Eso es calibración."
      />
      {curve.loading && <SkeletonBlock height={isDesktop ? 560 : 340} />}
      {curve.error && <ErrorState error={curve.error} onRetry={curve.reload} />}
      {curve.data && points.length === 0 && (
        <EmptyState
          icon={Target}
          title="Aún no hay curva de calibración"
          text="Se construye con el job semanal cuando hay predicciones evaluadas."
        />
      )}
      {points.length > 0 && (
        <div className="panel chart-panel">
          <CalibrationChart points={points} />
        </div>
      )}
    </div>
  );

  const side =
    points.length > 0 ? (
      <>
        <div className="panel pad">
          <span className="eyebrow">Error medio de calibración</span>
          <span className="d big-num accent">{error.toFixed(1)}%</span>
          <span className="muted-sm">Distancia media entre lo que dijo el modelo y lo que pasó. Menos es mejor.</span>
        </div>
        <div className="panel pad howto">
          <span className="eyebrow">Cómo leerlo</span>
          <div className="howto-row">
            <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
              <path className="cdiag" d="M2 18L26 2" />
            </svg>
            <span>La diagonal es la honestidad perfecta: dijo 60%, pasó 60%.</span>
          </div>
          <div className="howto-row">
            <svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
              <circle className="cdot" cx="9" cy="10" r="4" />
              <circle className="cdot" cx="20" cy="10" r="7" />
            </svg>
            <span>Cada punto agrupa probabilidades parecidas. Más grande, más partidos.</span>
          </div>
          <div className="howto-row">
            <ArrowUp size={20} className="muted-icon" />
            <span>Por encima de la diagonal: pasó más de lo que dijo el modelo.</span>
          </div>
        </div>
        <span className="muted-xs footnote">
          Modelo <span className="m">{CALIBRATION_MODEL}</span> · <span className="m">{fmtInt(total)}</span> probabilidades evaluadas
        </span>
      </>
    ) : null;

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

function CalibrationChart({ points }: { points: Point[] }) {
  const X0 = 80;
  const Y0 = 470;
  const SPAN = 440;
  const x = (v: number) => X0 + v * SPAN;
  const y = (v: number) => Y0 - v * SPAN;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg className="cal-svg" viewBox="0 0 600 530" role="img" aria-label="Curva de calibración">
      {ticks.map((t) => (
        <path key={`grid-${t}`} className="cgrid" d={`M${x(t)} ${Y0}V${Y0 - SPAN}M${X0} ${y(t)}H${X0 + SPAN}`} />
      ))}
      <path className="cdiag" d={`M${X0} ${Y0}L${X0 + SPAN} ${Y0 - SPAN}`} />
      <polyline className="cline" points={points.map((p) => `${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ")} />
      {points.map((p) => (
        <circle key={p.x} className="cdot" cx={x(p.x)} cy={y(p.y)} r={Math.min(13, 3.5 + Math.sqrt(p.n) / 12)}>
          <title>{`Dijo ${(p.x * 100).toFixed(0)}% · pasó ${(p.y * 100).toFixed(1)}% · ${fmtInt(p.n)} predicciones`}</title>
        </circle>
      ))}
      {ticks.map((t) => (
        <text key={`x-${t}`} className="tick tx" x={x(t)} y={Y0 + 26}>
          {t * 100}%
        </text>
      ))}
      {ticks.map((t) => (
        <text key={`y-${t}`} className="tick ty" x={X0 - 12} y={y(t) + 4}>
          {t * 100}%
        </text>
      ))}
      <text className="axis" x={X0 + SPAN / 2} y={522}>
        Probabilidad que dio el modelo
      </text>
      <text className="axis" x={18} y={Y0 - SPAN / 2} transform={`rotate(-90 18 ${Y0 - SPAN / 2})`}>
        Frecuencia real
      </text>
    </svg>
  );
}
