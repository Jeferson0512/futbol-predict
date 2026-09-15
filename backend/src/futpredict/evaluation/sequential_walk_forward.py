"""Walk-forward para modelos secuenciales (Elo y sus variantes).

Un modelo secuencial no se reentrena por ventana: para cada temporada de
evaluacion se construye con las temporadas previas y luego predice la evaluada
partido a partido, aprendiendo de cada resultado solo despues de predecirlo.

Los partidos que comparten kickoff se predicen todos con el estado ANTERIOR a
aplicar cualquiera de ellos, igual que hace `run_baseline_backtest`. Si no, el
primer partido de una jornada le filtraria informacion al resto.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Protocol

from futpredict.data.football_data_uk_catalog import season_range
from futpredict.domain.matches import MatchResult
from futpredict.evaluation.backtest import PredictionRow, summarize_predictions
from futpredict.evaluation.walk_forward import (
    DEFAULT_INITIAL_TRAIN_SEASONS,
    WalkForwardMetric,
)
from futpredict.evaluation.walk_forward_predictions import WalkForwardPrediction


class SequentialModel(Protocol):
    def predict_proba(self, match: MatchResult) -> tuple[float, float, float]: ...

    def observe(self, match: MatchResult) -> None: ...


# Recibe los partidos de entrenamiento de la ventana. Devuelve `None` cuando no
# alcanzan para construir el modelo: la ventana se omite en vez de inventar.
ModelBuilder = Callable[[Sequence[MatchResult]], SequentialModel | None]


def predict_sequence(
    model: SequentialModel,
    matches: Sequence[MatchResult],
    model_name: str,
) -> list[PredictionRow]:
    """Predice y actualiza en orden, por bloques de mismo kickoff."""
    ordered = sorted(matches, key=lambda match: match.kickoff_utc)
    rows: list[PredictionRow] = []
    index = 0
    while index < len(ordered):
        kickoff = ordered[index].kickoff_utc
        block: list[MatchResult] = []
        while index < len(ordered) and ordered[index].kickoff_utc == kickoff:
            block.append(ordered[index])
            index += 1
        for match in block:
            rows.append(PredictionRow(model_name, match, model.predict_proba(match)))
        for match in block:
            model.observe(match)
    return rows


@dataclass(frozen=True)
class SequentialWindow:
    """Una temporada evaluada: con que se construyo el modelo y que predijo."""

    division: str
    evaluation_season: str
    train_start_season: str
    train_end_season: str
    train_matches: list[MatchResult]
    eval_matches: list[MatchResult]
    model: SequentialModel
    rows: list[PredictionRow]

    def metrics(self) -> list[WalkForwardMetric]:
        return [
            WalkForwardMetric(
                division=self.division,
                evaluation_season=self.evaluation_season,
                train_start_season=self.train_start_season,
                train_end_season=self.train_end_season,
                train_window_start_utc=self.train_matches[0].kickoff_utc,
                train_window_end_utc=self.train_matches[-1].kickoff_utc,
                eval_window_start_utc=self.eval_matches[0].kickoff_utc,
                eval_window_end_utc=self.eval_matches[-1].kickoff_utc,
                summary=summary,
            )
            for summary in summarize_predictions(self.rows)
        ]

    def predictions(self) -> list[WalkForwardPrediction]:
        return [
            WalkForwardPrediction(
                division=self.division,
                evaluation_season=self.evaluation_season,
                train_start_season=self.train_start_season,
                train_end_season=self.train_end_season,
                train_window_start_utc=self.train_matches[0].kickoff_utc,
                train_window_end_utc=self.train_matches[-1].kickoff_utc,
                eval_window_start_utc=self.eval_matches[0].kickoff_utc,
                eval_window_end_utc=self.eval_matches[-1].kickoff_utc,
                prediction=row,
            )
            for row in self.rows
        ]


def sequential_walk_forward_windows(
    matches: Sequence[MatchResult],
    *,
    build_model: ModelBuilder,
    model_name: str,
    start_season: str,
    end_season: str,
    initial_train_seasons: int = DEFAULT_INITIAL_TRAIN_SEASONS,
    seasons: Sequence[str] | None = None,
) -> list[SequentialWindow]:
    season_list = list(seasons) if seasons is not None else season_range(start_season, end_season)
    if initial_train_seasons < 1:
        msg = "initial_train_seasons must be positive"
        raise ValueError(msg)
    if len(season_list) <= initial_train_seasons:
        msg = "season range must leave at least one evaluation season"
        raise ValueError(msg)

    season_set = set(season_list)
    by_division: dict[str, list[MatchResult]] = {}
    for match in matches:
        if match.season in season_set:
            by_division.setdefault(match.division, []).append(match)

    windows: list[SequentialWindow] = []
    for division, division_matches in sorted(by_division.items()):
        ordered = sorted(division_matches, key=lambda match: match.kickoff_utc)
        for eval_index in range(initial_train_seasons, len(season_list)):
            train_seasons = set(season_list[:eval_index])
            eval_season = season_list[eval_index]
            train_matches = [match for match in ordered if match.season in train_seasons]
            eval_matches = [match for match in ordered if match.season == eval_season]
            if not train_matches or not eval_matches:
                continue
            model = build_model(train_matches)
            if model is None:
                continue
            rows = predict_sequence(model, eval_matches, model_name)
            if not rows:
                continue
            windows.append(
                SequentialWindow(
                    division=division,
                    evaluation_season=eval_season,
                    train_start_season=season_list[0],
                    train_end_season=season_list[eval_index - 1],
                    train_matches=train_matches,
                    eval_matches=eval_matches,
                    model=model,
                    rows=rows,
                )
            )
    return windows
