"""Walk-forward para el Elo ajustado por altitud.

Elo es secuencial, no se reentrena por ventana: para cada temporada de
evaluacion se recorren las previas para dejar los ratings al dia y luego se
predice la temporada evaluada partido a partido. La mecanica de ventanas y
bloques de mismo kickoff vive en `sequential_walk_forward`.
"""

from __future__ import annotations

from collections.abc import Sequence

from futpredict.domain.matches import MatchResult
from futpredict.evaluation.backtest import PredictionRow
from futpredict.evaluation.sequential_walk_forward import (
    SequentialWindow,
    sequential_walk_forward_windows,
)
from futpredict.evaluation.sequential_walk_forward import (
    predict_sequence as _predict_sequence,
)
from futpredict.evaluation.walk_forward import (
    DEFAULT_INITIAL_TRAIN_SEASONS,
    WalkForwardMetric,
)
from futpredict.evaluation.walk_forward_predictions import WalkForwardPrediction
from futpredict.models.altitude_elo import (
    ALTITUDE_ELO_MODEL_NAME,
    AltitudeEloConfig,
    AltitudeEloModel,
)


def predict_sequence(
    model: AltitudeEloModel,
    matches: Sequence[MatchResult],
    model_name: str = ALTITUDE_ELO_MODEL_NAME,
) -> list[PredictionRow]:
    """Predice y actualiza en orden, por bloques de mismo kickoff."""
    return _predict_sequence(model, matches, model_name)


def _windows(
    matches: Sequence[MatchResult],
    *,
    start_season: str,
    end_season: str,
    initial_train_seasons: int,
    seasons: Sequence[str] | None,
    config: AltitudeEloConfig | None,
    model_name: str,
) -> list[SequentialWindow]:
    return sequential_walk_forward_windows(
        matches,
        build_model=lambda train: AltitudeEloModel(config).fit(train),
        model_name=model_name,
        start_season=start_season,
        end_season=end_season,
        initial_train_seasons=initial_train_seasons,
        seasons=seasons,
    )


def run_altitude_elo_walk_forward(
    matches: Sequence[MatchResult],
    *,
    start_season: str,
    end_season: str,
    initial_train_seasons: int = DEFAULT_INITIAL_TRAIN_SEASONS,
    seasons: Sequence[str] | None = None,
    config: AltitudeEloConfig | None = None,
    model_name: str = ALTITUDE_ELO_MODEL_NAME,
) -> list[WalkForwardMetric]:
    windows = _windows(
        matches,
        start_season=start_season,
        end_season=end_season,
        initial_train_seasons=initial_train_seasons,
        seasons=seasons,
        config=config,
        model_name=model_name,
    )
    return [metric for window in windows for metric in window.metrics()]


def run_altitude_elo_walk_forward_predictions(
    matches: Sequence[MatchResult],
    *,
    start_season: str,
    end_season: str,
    initial_train_seasons: int = DEFAULT_INITIAL_TRAIN_SEASONS,
    seasons: Sequence[str] | None = None,
    config: AltitudeEloConfig | None = None,
    model_name: str = ALTITUDE_ELO_MODEL_NAME,
) -> list[WalkForwardPrediction]:
    windows = _windows(
        matches,
        start_season=start_season,
        end_season=end_season,
        initial_train_seasons=initial_train_seasons,
        seasons=seasons,
        config=config,
        model_name=model_name,
    )
    return [prediction for window in windows for prediction in window.predictions()]
