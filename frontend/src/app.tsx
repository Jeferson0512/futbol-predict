import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Home,
  ListChecks,
  Moon,
  Sun,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BrandMark } from "./components/ui";
import { useJson } from "./lib/api";
import { FIXTURES_PATH, LEAGUES, type FixturePredictions } from "./lib/football";
import { Analitico } from "./views/analitico";
import { Calibracion } from "./views/calibracion";
import { Inicio } from "./views/inicio";
import { Modelos } from "./views/modelos";
import { Proximos } from "./views/proximos";
import { Resultados } from "./views/resultados";

export type Section = "inicio" | "proximos" | "resultados" | "calibracion" | "modelos" | "analitico";

export type Nav = {
  go: (section: Section) => void;
  openLeague: (division: string) => void;
  openMatch: (division: string, matchId: number) => void;
};

const SECTIONS: ReadonlyArray<{ key: Section; label: string; icon: LucideIcon }> = [
  { key: "inicio", label: "Inicio", icon: Home },
  { key: "proximos", label: "Próximos", icon: CalendarDays },
  { key: "resultados", label: "Resultados", icon: ListChecks },
  { key: "calibracion", label: "Calibración", icon: Target },
  { key: "modelos", label: "Modelos", icon: Trophy },
];
const PER_LEAGUE: ReadonlyArray<Section> = ["proximos", "resultados", "modelos"];
const THEME_KEY = "futpredict-theme";
const SECTION_KEYS: ReadonlyArray<string> = [...SECTIONS.map((s) => s.key), "analitico"];

function readHash(): { section: Section; division: string; matchId: number | null } {
  const [section = "", division = "", match = ""] = window.location.hash.replace(/^#\/?/, "").split("/");
  const id = Number.parseInt(match, 10);
  return {
    section: SECTION_KEYS.includes(section) ? (section as Section) : "inicio",
    division: LEAGUES.some((league) => league.code === division) ? division : "PER1",
    matchId: Number.isFinite(id) ? id : null,
  };
}

type Theme = "dark" | "light";

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Sin almacenamiento (modo privado): el tema dura solo esta visita.
    }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function LeagueChips(props: { value: string; counts: Map<string, number>; disabled: boolean; onChange: (code: string) => void }) {
  const { value, counts, disabled, onChange } = props;
  return (
    <div className={`chips${disabled ? " off" : ""}`} role="tablist" aria-label="Ligas">
      {LEAGUES.map((league) => (
        <button
          key={league.code}
          type="button"
          role="tab"
          aria-selected={value === league.code}
          className={`chip${value === league.code ? " on" : ""}`}
          onClick={() => onChange(league.code)}
        >
          {league.name}
          {counts.size > 0 && <span className="cnt m">{counts.get(league.code) ?? 0}</span>}
        </button>
      ))}
    </div>
  );
}

export function App() {
  const [theme, toggleTheme] = useTheme();
  const isDesktop = useMediaQuery("(min-width: 1100px)");
  const [initial] = useState(readHash);
  const [section, setSection] = useState<Section>(initial.section);
  const [division, setDivision] = useState(initial.division);
  const [matchId, setMatchId] = useState<number | null>(initial.matchId);

  // Sección, liga y partido viven en la URL (#proximos/PER1/38218): recargar o compartir el enlace conserva la vista.
  useEffect(() => {
    const match = section === "proximos" && matchId !== null ? `/${matchId}` : "";
    window.history.replaceState(null, "", `#${section}/${division}${match}`);
  }, [section, division, matchId]);

  const fixtures = useJson<FixturePredictions>(FIXTURES_PATH);
  const counts = useMemo(() => {
    const byLeague = new Map<string, number>();
    for (const row of fixtures.data?.rows ?? []) {
      byLeague.set(row.fixture.division, (byLeague.get(row.fixture.division) ?? 0) + 1);
    }
    return byLeague;
  }, [fixtures.data]);

  const show = (next: Section, nextMatch: number | null = null) => {
    setSection(next);
    setMatchId(nextMatch);
    window.scrollTo({ top: 0 });
  };
  const nav: Nav = {
    go: (next) => show(next),
    openLeague: (code) => {
      setDivision(code);
      show("proximos");
    },
    openMatch: (code, id) => {
      setDivision(code);
      show("proximos", id);
    },
  };

  const perLeague = PER_LEAGUE.includes(section);
  const pickLeague = (code: string) => {
    setDivision(code);
    show(perLeague ? section : "proximos");
  };
  const chips = <LeagueChips value={division} counts={counts} disabled={section === "calibracion"} onChange={pickLeague} />;
  const picker = isDesktop ? undefined : <div className="rail-mobile">{chips}</div>;

  let view: ReactNode;
  switch (section) {
    case "inicio":
      view = <Inicio nav={nav} isDesktop={isDesktop} />;
      break;
    case "proximos":
      view = (
        <Proximos
          division={division}
          isDesktop={isDesktop}
          matchId={matchId}
          onSelect={setMatchId}
          nav={nav}
          picker={picker}
        />
      );
      break;
    case "resultados":
      view = <Resultados division={division} isDesktop={isDesktop} picker={picker} />;
      break;
    case "calibracion":
      view = <Calibracion isDesktop={isDesktop} />;
      break;
    case "modelos":
      view = <Modelos division={division} isDesktop={isDesktop} picker={picker} />;
      break;
    case "analitico":
      view = <Analitico isDesktop={isDesktop} />;
      break;
  }

  return (
    <div className="app">
      <header className="app-header">
        <button type="button" className="brand" onClick={() => nav.go("inicio")}>
          <BrandMark size={isDesktop ? 36 : 32} />
          <span className="brand-text">
            <span className="brand-name">Futbol Predict</span>
            <span className="brand-sub">Pronósticos 1X2 · 8 ligas</span>
          </span>
        </button>
        {isDesktop && (
          <nav className="nav" aria-label="Secciones">
            {SECTIONS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={`nav-btn${section === key ? " on" : ""}`}
                aria-current={section === key ? "page" : undefined}
                onClick={() => nav.go(key)}
              >
                <span className="nd" />
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="header-actions">
          {isDesktop ? (
            <button type="button" className={`ghost${section === "analitico" ? " on" : ""}`} onClick={() => nav.go("analitico")}>
              Panel analítico
              <ArrowUpRight size={15} />
            </button>
          ) : (
            <button
              type="button"
              className={`icon-btn${section === "analitico" ? " on" : ""}`}
              onClick={() => nav.go("analitico")}
              aria-label="Panel analítico"
            >
              <BarChart3 size={18} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      {isDesktop && (
        <div className="rail">
          <span className="eyebrow">Liga</span>
          {chips}
          {section === "calibracion" && <span className="rail-note">La calibración combina todas las ligas con cuotas</span>}
        </div>
      )}

      <main className="page">{view}</main>

      {!isDesktop && (
        <nav className="tabbar" aria-label="Secciones">
          {SECTIONS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={`tab${section === key ? " on" : ""}`}
              aria-current={section === key ? "page" : undefined}
              onClick={() => nav.go(key)}
            >
              <span className="pill">
                <Icon size={21} strokeWidth={1.8} />
              </span>
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
