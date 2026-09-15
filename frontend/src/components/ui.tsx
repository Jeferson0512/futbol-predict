import { Check, RefreshCw, WifiOff, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { apiBaseUrl } from "../lib/api";
import { FORM_LABEL, OUTCOMES, OUTCOME_KEYS, initials, recIndex, type Probs } from "../lib/football";

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg className="ic" width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.6l4.2 3-1.6 4.9H9.4l-1.6-4.9z" />
        <path d="M12 3v4.6M16.2 10.6l4.5-1.4M14.6 15.5l2.8 3.9M9.4 15.5l-2.8 3.9M7.8 10.6L3.3 9.2" />
      </svg>
    </span>
  );
}

export function Crest({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span className="crest" style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.3)) }} title={name}>
      {initials(name)}
    </span>
  );
}

export function ProbBar({ probs, height = 8 }: { probs: Probs; height?: number }) {
  const rec = recIndex(probs);
  return (
    <span
      className="bar"
      style={{ height }}
      role="img"
      aria-label={`Local ${probs[0]}%, empate ${probs[1]}%, visita ${probs[2]}%`}
    >
      {OUTCOME_KEYS.map((key, i) => (
        <span key={key} className={`seg ${key}${i === rec ? " on" : ""}`} style={{ flexGrow: probs[i] }} />
      ))}
    </span>
  );
}

export function ProbNumbers({ probs, labels = false }: { probs: Probs; labels?: boolean }) {
  const rec = recIndex(probs);
  return (
    <span className="prob-nums">
      {OUTCOME_KEYS.map((key, i) => (
        <span key={key} className={`pv m${i === rec ? " on" : ""}`}>
          {labels ? `${OUTCOMES[i]} ` : ""}
          {probs[i]}%
        </span>
      ))}
    </span>
  );
}

export function PickChip({ probs }: { probs: Probs }) {
  const rec = recIndex(probs);
  return (
    <span className={`pk pk-${rec}`}>
      {OUTCOMES[rec]} {probs[rec]}%
    </span>
  );
}

export function Donut({ probs, size = 132, stroke = 12 }: { probs: Probs; size?: number; stroke?: number }) {
  const rec = recIndex(probs);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const starts = [0, probs[0], probs[0] + probs[1]];
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="donut-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {OUTCOME_KEYS.map((key, i) => (
          <circle
            key={key}
            className={`donut-arc ${key}${i === rec ? "" : " dim"}`}
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeWidth={stroke}
            strokeDasharray={`${Math.max((probs[i] / 100) * c - 3, 0.5)} ${c}`}
            strokeDashoffset={-(starts[i] / 100) * c}
          />
        ))}
      </svg>
      <div className="donut-center">
        <span className="d donut-pct" style={{ fontSize: Math.round(size * 0.22) }}>
          {probs[rec]}%
        </span>
        <span className={`donut-label tone-${rec}`} style={{ fontSize: size < 110 ? 9.5 : 11 }}>
          {OUTCOMES[rec]}
        </span>
      </div>
    </div>
  );
}

export function FormDots({ form, size = 22 }: { form: readonly string[]; size?: number }) {
  return (
    <span className="form">
      {form.map((result, i) => (
        <span key={i} className={`fd fd-${result}`} style={{ width: size, height: size }}>
          {FORM_LABEL[result] ?? result}
        </span>
      ))}
    </span>
  );
}

export function Meter({ value }: { value: number }) {
  return (
    <span className="meter">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

export function HitMark({ hit, size = 28 }: { hit: boolean; size?: number }) {
  const Icon = hit ? Check : X;
  return (
    <span className={`mk ${hit ? "good" : "bad"}`} style={{ width: size, height: size }} aria-label={hit ? "Acertó" : "Falló"}>
      <Icon size={Math.round(size * 0.56)} strokeWidth={2.6} />
    </span>
  );
}

export function Kpi(props: { label: string; value: string; sub?: string; meter?: number; mono?: boolean; className?: string }) {
  const { label, value, sub, meter, mono, className } = props;
  return (
    <div className={`panel kpi${className ? ` ${className}` : ""}`}>
      <span className="eyebrow">{label}</span>
      <span className="d kpi-value">{value}</span>
      {meter !== undefined && <Meter value={meter} />}
      {sub && <span className={`kpi-sub ellip${mono ? " m" : ""}`}>{sub}</span>}
    </div>
  );
}

export function PageHead({ title, lede, aside }: { title: string; lede?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="head">
      <div>
        <h1 className="title">{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {aside}
    </div>
  );
}

export function DayHead({ day, count }: { day: string; count: number }) {
  return (
    <div className="day-head">
      {day}
      <span className="m day-count">{count}</span>
      <span className="day-rule" />
    </div>
  );
}

export function SegControl<T extends string>(props: {
  label: string;
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
}) {
  const { label, value, options, onChange } = props;
  return (
    <div className="seg-ctl" role="tablist" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          className={`seg-btn${value === key ? " on" : ""}`}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function SkeletonList({ rows = 5, height = 62 }: { rows?: number; height?: number }) {
  return (
    <div className="sk-list" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sk-row" style={{ height }}>
          <span className="sk" style={{ width: 40, height: 12 }} />
          <span className="sk" style={{ flex: "1 1 auto", height: 12 }} />
          <span className="sk hide-mobile" style={{ width: 90, height: 8, borderRadius: 999 }} />
          <span className="sk" style={{ width: 58, height: 22, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

export function SkeletonBlock({ height }: { height: number }) {
  return <span className="sk sk-block" style={{ height }} aria-busy="true" aria-label="Cargando" />;
}

export function EmptyState(props: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  const { icon: Icon, title, text, children } = props;
  return (
    <div className="panel state">
      <span className="orb brand">
        <Icon size={30} strokeWidth={1.8} />
      </span>
      <h2 className="d state-title">{title}</h2>
      <p className="state-text">{text}</p>
      {children && <div className="state-actions">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact = false }: { error: string; onRetry: () => void; compact?: boolean }) {
  return (
    <div className={compact ? "state compact" : "panel state"}>
      <span className="orb bad">
        <WifiOff size={compact ? 22 : 30} strokeWidth={1.8} />
      </span>
      <h2 className="d state-title">No pudimos conectar con la API</h2>
      {!compact && <p className="state-text">Revisa que el backend esté corriendo en {apiBaseUrl} y vuelve a intentar.</p>}
      <span className="m state-code">{error}</span>
      <div className="state-actions">
        <button type="button" className="btn" onClick={onRetry}>
          <RefreshCw size={16} />
          Reintentar
        </button>
      </div>
    </div>
  );
}
