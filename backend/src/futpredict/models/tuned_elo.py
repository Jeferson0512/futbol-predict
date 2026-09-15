"""Elo con k, ventaja local y empate afinados por liga.

`elo_simple` usa los mismos parametros en las 8 ligas: k=20, ventaja local de
65 puntos y un empate FIJO de 0.26. Medido sobre los partidos jugados, la tasa
de empate va de 0.234 (Premier) a 0.312 (Argentina) y, dentro de cada liga, los
partidos parejos empatan mas que los desiguales. Poner la tasa media de cada
liga casi no mueve el RPS (+-0.0002); lo que si lo mueve es que el empate
dependa de lo parejo del partido:

    p_empate = empate_max * (1 - pendiente * |2 * E_local - 1|)

con E_local el score esperado del local (0.5 = partido parejo). Local y visita
se reparten el resto en proporcion a E_local, igual que en `elo_simple`.

Los cuatro parametros se eligen por rejilla minimizando el RPS SOLO sobre los
partidos que recibe `tuned`: en el walk-forward son las temporadas de
entrenamiento de cada ventana. La primera temporada no puntua porque es rodaje
(todos los equipos parten de 1500). En las ligas con tabla de altitudes la
ventaja local suma el desnivel, como en `elo_altitude`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import product

import numpy as np

from futpredict.data.altitude import altitude_gap_m
from futpredict.domain.matches import MatchResult
from futpredict.models.altitude_elo import (
    AltitudeEloConfig,
    AltitudeEloModel,
    altitude_bonus,
)
from futpredict.models.elo import (
    EloConfig,
    actual_home_score,
    expected_home_score,
    goal_multiplier,
)

TUNED_ELO_MODEL_NAME = "elo_tuned"

# Rejilla fijada antes de medir. Se probo una mas ancha (k 5-30, ventaja 35-110,
# empate hasta 0.40) porque algunas ventanas tocaban los bordes, y fuera de
# muestra fue igual o peor en las 8 ligas (PER1 0.1878 vs 0.1873): mas opciones
# solo le dan al afinado mas ruido que perseguir.
K_GRID = (10.0, 15.0, 20.0, 25.0)
HOME_ADVANTAGE_GRID = (50.0, 65.0, 80.0, 95.0)
DRAW_MAX_GRID = (0.22, 0.24, 0.26, 0.28, 0.30, 0.32, 0.34, 0.36)
DRAW_SLOPE_GRID = (0.0, 0.25, 0.5, 0.75, 1.0)
# Con pendiente 1 un partido muy desigual dejaria el empate en cero, y ningun
# partido de liga tiene empate imposible.
MIN_DRAW_PROBABILITY = 0.02
# Con menos partidos puntuables la rejilla elegiria ruido: el modelo se omite
# en vez de devolver una copia de `elo_simple`.
MIN_TUNING_MATCHES = 150


@dataclass(frozen=True)
class TunedEloParams:
    """Parametros de una liga. Los valores por defecto reproducen `elo_simple`."""

    k: float = 20.0
    home_advantage: float = 65.0
    draw_max: float = 0.26
    draw_slope: float = 0.0


def draw_probability(home_expected: float, params: TunedEloParams) -> float:
    """Probabilidad de empate: maxima en un partido parejo, menor si es desigual."""
    imbalance = abs(2.0 * home_expected - 1.0)
    return max(MIN_DRAW_PROBABILITY, params.draw_max * (1.0 - params.draw_slope * imbalance))


class TunedEloModel:
    """Elo secuencial con los parametros de su liga.

    Misma mecanica que `AltitudeEloModel` (predice antes de aplicar cada
    resultado); solo cambian k, la ventaja local base y el reparto del empate.
    """

    def __init__(self, params: TunedEloParams | None = None) -> None:
        self.params = params or TunedEloParams()
        self._elo = AltitudeEloModel(_altitude_config(self.params))

    @classmethod
    def tuned(
        cls,
        matches: Sequence[MatchResult],
        *,
        min_matches: int = MIN_TUNING_MATCHES,
    ) -> TunedEloModel | None:
        """Afina con `matches` y deja los ratings al dia con esos mismos partidos."""
        params = tune_elo_params(matches, min_matches=min_matches)
        if params is None:
            return None
        return cls(params).fit(matches)

    def rating(self, division: str, team: str) -> float:
        return self._elo.rating(division, team)

    def home_expected(self, match: MatchResult) -> float:
        return self._elo.home_expected(match)

    def predict_proba(self, match: MatchResult) -> tuple[float, float, float]:
        home_expected = self.home_expected(match)
        draw = draw_probability(home_expected, self.params)
        decisive = 1.0 - draw
        return (home_expected * decisive, draw, (1.0 - home_expected) * decisive)

    def observe(self, match: MatchResult) -> None:
        """Aplica el resultado de un partido ya predicho."""
        self._elo.observe(match)

    def fit(self, matches: Sequence[MatchResult]) -> TunedEloModel:
        """Consume partidos historicos para dejar los ratings al dia."""
        self._elo.fit(matches)
        return self


def tune_elo_params(
    matches: Sequence[MatchResult],
    *,
    min_matches: int = MIN_TUNING_MATCHES,
) -> TunedEloParams | None:
    """Elige k, ventaja local y curva de empate con el menor RPS en `matches`.

    Solo mira los partidos recibidos: quien llama decide que son de
    entrenamiento. Cada candidato recorre la historia en orden y predice cada
    jornada antes de aplicar sus resultados, igual que el walk-forward.
    Devuelve `None` si no hay suficientes partidos para puntuar.
    """
    ordered = sorted(matches, key=lambda match: match.kickoff_utc)
    first_season: dict[str, str] = {}
    for match in ordered:
        first_season.setdefault(match.division, match.season)
    scored = np.array(
        [match.season != first_season[match.division] for match in ordered],
        dtype=bool,
    )
    if int(scored.sum()) < min_matches:
        return None

    home_won = np.array([match.outcome == "H" for match in ordered], dtype=float)[scored]
    drawn = np.array([match.outcome == "D" for match in ordered], dtype=float)[scored]
    draw_grid = np.array(list(product(DRAW_MAX_GRID, DRAW_SLOPE_GRID)), dtype=float)
    draw_max = draw_grid[:, 0:1]
    draw_slope = draw_grid[:, 1:2]
    data = _tuning_data(ordered)

    best: TunedEloParams | None = None
    best_rps = float("inf")
    for k, home_advantage in product(K_GRID, HOME_ADVANTAGE_GRID):
        expected = np.array(_home_expected_scores(data, k, home_advantage), dtype=float)[scored]
        imbalance = np.abs(2.0 * expected - 1.0)
        draw = np.maximum(MIN_DRAW_PROBABILITY, draw_max * (1.0 - draw_slope * imbalance))
        home = expected * (1.0 - draw)
        rps = ((home - home_won) ** 2 + (home + draw - home_won - drawn) ** 2) / 2.0
        mean_rps = rps.mean(axis=1)
        index = int(np.argmin(mean_rps))
        if float(mean_rps[index]) < best_rps:
            best_rps = float(mean_rps[index])
            best = TunedEloParams(
                k=k,
                home_advantage=home_advantage,
                draw_max=float(draw_grid[index, 0]),
                draw_slope=float(draw_grid[index, 1]),
            )
    return best


def _altitude_config(params: TunedEloParams) -> AltitudeEloConfig:
    return AltitudeEloConfig(
        elo=EloConfig(k=params.k, home_advantage=params.home_advantage),
        base_home_advantage=params.home_advantage,
    )


@dataclass(frozen=True)
class _TuningData:
    """Partidos precalculados para recorrer la historia muchas veces rapido.

    Afinar recorre la historia una vez por candidato de k y ventaja local, y en
    el API esto corre dentro de un request. Recorrerla con indices y listas en
    vez de pasar por `AltitudeEloModel` es varias veces mas rapido; un test
    comprueba que da exactamente las mismas probabilidades.
    """

    home: list[int]
    away: list[int]
    altitude_bonus: list[float]
    goal_weight: list[float]
    home_score: list[float]
    block_ends: list[int]
    teams: int
    initial_rating: float


def _tuning_data(ordered: Sequence[MatchResult]) -> _TuningData:
    config = _altitude_config(TunedEloParams())
    team_ids: dict[tuple[str, str], int] = {}
    home: list[int] = []
    away: list[int] = []
    bonus: list[float] = []
    goal_weight: list[float] = []
    home_score: list[float] = []
    block_ends: list[int] = []
    for index, match in enumerate(ordered):
        if index > 0 and match.kickoff_utc != ordered[index - 1].kickoff_utc:
            block_ends.append(index)
        home.append(team_ids.setdefault((match.division, match.home_team), len(team_ids)))
        away.append(team_ids.setdefault((match.division, match.away_team), len(team_ids)))
        gap = altitude_gap_m(match.home_team, match.away_team, match.division)
        bonus.append(altitude_bonus(gap, config))
        goal_weight.append(
            goal_multiplier(match.home_goals, match.away_goals)
            if config.elo.goal_difference_factor
            else 1.0
        )
        home_score.append(actual_home_score(match.home_goals, match.away_goals))
    if ordered:
        block_ends.append(len(ordered))
    return _TuningData(
        home=home,
        away=away,
        altitude_bonus=bonus,
        goal_weight=goal_weight,
        home_score=home_score,
        block_ends=block_ends,
        teams=len(team_ids),
        initial_rating=config.initial_rating,
    )


def _home_expected_scores(data: _TuningData, k: float, home_advantage: float) -> list[float]:
    """Score esperado del local en cada partido, con el estado previo a su jornada.

    Replica `TunedEloModel`: predice con la ventaja base mas el desnivel y
    actualiza como `update_elo`, con la ventaja base.
    """
    ratings = [data.initial_rating] * data.teams
    expected = [0.0] * len(data.home)
    start = 0
    for end in data.block_ends:
        for index in range(start, end):
            expected[index] = expected_home_score(
                ratings[data.home[index]],
                ratings[data.away[index]],
                home_advantage + data.altitude_bonus[index],
            )
        for index in range(start, end):
            home = data.home[index]
            away = data.away[index]
            update_expected = expected_home_score(ratings[home], ratings[away], home_advantage)
            adjustment = k * data.goal_weight[index] * (data.home_score[index] - update_expected)
            ratings[home] = ratings[home] + adjustment
            ratings[away] = ratings[away] - adjustment
        start = end
    return expected
