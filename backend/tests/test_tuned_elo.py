from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta

import numpy as np
import pytest

from futpredict.domain.matches import MatchResult, result_from_goals
from futpredict.evaluation.tuned_elo_walk_forward import tuned_elo_walk_forward_windows
from futpredict.models import tuned_elo
from futpredict.models.elo import EloConfig, expected_home_score, update_elo
from futpredict.models.tuned_elo import (
    MIN_DRAW_PROBABILITY,
    TUNED_ELO_MODEL_NAME,
    TunedEloModel,
    TunedEloParams,
    draw_probability,
    tune_elo_params,
)

_EUROPE = ("Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta")
# Sedes reales de la tabla de altitudes: el desnivel entra en la ventaja local.
_PERU = ("Cusco FC", "Alianza Lima", "Sport Huancayo", "Sport Boys", "Melgar", "Universitario")
_SEASONS = ("2021", "2022", "2023", "2024")


def _league(
    division: str,
    teams: tuple[str, ...],
    seasons: tuple[str, ...] = _SEASONS,
    *,
    extra_draws: float = 0.0,
    seed: int = 20260915,
) -> list[MatchResult]:
    """Liga sintetica: fuerzas fijas, goles Poisson y 3 partidos por kickoff."""
    rng = np.random.default_rng(seed)
    strength = {team: 0.35 * (len(teams) - 1 - index) for index, team in enumerate(teams)}
    matches: list[MatchResult] = []
    for season_index, season in enumerate(seasons):
        start = datetime(2021 + season_index, 2, 1, 15, 0, tzinfo=UTC)
        slot = 0
        for home in teams:
            for away in teams:
                if home == away:
                    continue
                edge = strength[home] - strength[away]
                home_goals = int(rng.poisson(max(0.2, 1.4 + 0.3 * edge)))
                away_goals = int(rng.poisson(max(0.2, 1.1 - 0.3 * edge)))
                if rng.random() < extra_draws:
                    away_goals = home_goals
                matches.append(
                    MatchResult(
                        # Bloques de mismo kickoff, como una jornada real.
                        kickoff_utc=start + timedelta(days=slot // 3),
                        season=season,
                        division=division,
                        home_team=home,
                        away_team=away,
                        home_goals=home_goals,
                        away_goals=away_goals,
                        outcome=result_from_goals(home_goals, away_goals),
                    )
                )
                slot += 1
    return matches


# --- reparto del empate -----------------------------------------------------


def test_draw_is_highest_for_even_matches() -> None:
    params = TunedEloParams(draw_max=0.30, draw_slope=0.5)

    parejo = draw_probability(0.5, params)
    desigual = draw_probability(0.8, params)

    assert parejo == pytest.approx(0.30)
    assert desigual < parejo
    # Solo importa cuan desigual es, no a favor de quien.
    assert draw_probability(0.2, params) == pytest.approx(desigual)


def test_draw_probability_has_a_floor() -> None:
    params = TunedEloParams(draw_max=0.30, draw_slope=1.0)

    assert draw_probability(1.0, params) == MIN_DRAW_PROBABILITY


def test_probabilities_sum_to_one() -> None:
    matches = _league("E0", _EUROPE, ("2021",))
    for params in (TunedEloParams(), TunedEloParams(k=10.0, draw_max=0.36, draw_slope=1.0)):
        model = TunedEloModel(params).fit(matches)

        assert sum(model.predict_proba(matches[0])) == pytest.approx(1.0)


def test_default_params_reproduce_elo_simple() -> None:
    """Control: sin afinar, el modelo debe ser identico a `elo_simple`."""
    matches = _league("E0", _EUROPE, ("2021",))
    model = TunedEloModel().fit(matches)

    ratings: dict[str, float] = {}
    for match in sorted(matches, key=lambda item: item.kickoff_utc):
        home, away = update_elo(
            ratings.get(match.home_team, 1500.0),
            ratings.get(match.away_team, 1500.0),
            match.home_goals,
            match.away_goals,
            EloConfig(),
        )
        ratings[match.home_team] = home
        ratings[match.away_team] = away
    first = matches[0]
    expected = expected_home_score(ratings[first.home_team], ratings[first.away_team], 65.0)

    assert model.predict_proba(first) == pytest.approx(
        (expected * 0.74, 0.26, (1.0 - expected) * 0.74)
    )


# --- afinado ----------------------------------------------------------------


@pytest.mark.parametrize(("division", "teams"), [("E0", _EUROPE), ("PER1", _PERU)])
def test_fast_tuning_path_matches_the_model(division: str, teams: tuple[str, ...]) -> None:
    """El recorrido rapido del afinado debe dar lo mismo que el modelo real."""
    matches = sorted(_league(division, teams), key=lambda match: match.kickoff_utc)
    model = TunedEloModel(TunedEloParams(k=15.0, home_advantage=80.0))

    reference: list[float] = []
    index = 0
    while index < len(matches):
        block = [m for m in matches[index:] if m.kickoff_utc == matches[index].kickoff_utc]
        reference.extend(model.home_expected(match) for match in block)
        for match in block:
            model.observe(match)
        index += len(block)

    fast = tuned_elo._home_expected_scores(tuned_elo._tuning_data(matches), 15.0, 80.0)

    assert fast == pytest.approx(reference, abs=1e-12)


def test_tuning_follows_how_much_a_league_draws() -> None:
    normal = tune_elo_params(_league("E0", _EUROPE), min_matches=50)
    empatadora = tune_elo_params(_league("E0", _EUROPE, extra_draws=0.3), min_matches=50)

    assert normal is not None
    assert empatadora is not None
    assert empatadora.draw_max > normal.draw_max


def test_first_season_does_not_score() -> None:
    """La primera temporada es rodaje del Elo: no cuenta para elegir parametros."""
    matches = _league("E0", _EUROPE, ("2021", "2022"))
    per_season = len(_EUROPE) * (len(_EUROPE) - 1)

    assert tune_elo_params(matches, min_matches=per_season) is not None
    assert tune_elo_params(matches, min_matches=per_season + 1) is None


def test_tuned_returns_none_without_enough_history() -> None:
    assert TunedEloModel.tuned(_league("E0", _EUROPE, ("2021",))) is None


# --- walk-forward -----------------------------------------------------------


def test_walk_forward_windows_are_temporal() -> None:
    windows = tuned_elo_walk_forward_windows(
        _league("E0", _EUROPE),
        start_season=_SEASONS[0],
        end_season=_SEASONS[-1],
        initial_train_seasons=2,
        seasons=list(_SEASONS),
        min_tuning_matches=50,
    )

    assert [window.evaluation_season for window in windows] == ["2023", "2024"]
    for window in windows:
        metric = window.metrics()[0]
        assert metric.summary.model == TUNED_ELO_MODEL_NAME
        assert metric.train_end_season < metric.evaluation_season
        assert metric.train_window_end_utc < metric.eval_window_start_utc
        assert len(window.predictions()) == len(window.eval_matches)


def test_walk_forward_does_not_tune_on_the_evaluated_season() -> None:
    """Cambiar los resultados de la temporada evaluada no cambia sus parametros."""
    original = _league("E0", _EUROPE)
    all_draws = [
        replace(match, away_goals=match.home_goals, outcome="D")
        if match.season == _SEASONS[-1]
        else match
        for match in original
    ]

    def last_window(matches: list[MatchResult]) -> TunedEloModel:
        windows = tuned_elo_walk_forward_windows(
            matches,
            start_season=_SEASONS[0],
            end_season=_SEASONS[-1],
            initial_train_seasons=2,
            seasons=list(_SEASONS),
            min_tuning_matches=50,
        )
        model = windows[-1].model
        assert isinstance(model, TunedEloModel)
        return model

    assert last_window(all_draws).params == last_window(original).params


def test_walk_forward_skips_windows_without_enough_history() -> None:
    windows = tuned_elo_walk_forward_windows(
        _league("E0", _EUROPE),
        start_season=_SEASONS[0],
        end_season=_SEASONS[-1],
        initial_train_seasons=2,
        seasons=list(_SEASONS),
        min_tuning_matches=10_000,
    )

    assert windows == []


def test_model_name_is_stable() -> None:
    # Viaja a model_versions y a la app: cambiarlo rompe el historico.
    assert TUNED_ELO_MODEL_NAME == "elo_tuned"
