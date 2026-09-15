"""Walk-forward del Elo afinado por liga.

Cada ventana afina k, ventaja local y empate SOLO con sus temporadas de
entrenamiento y despues predice la temporada evaluada con esos parametros. Las
ventanas sin historia suficiente para afinar se omiten.
"""

from __future__ import annotations

from collections.abc import Sequence

from futpredict.domain.matches import MatchResult
from futpredict.evaluation.sequential_walk_forward import (
    SequentialWindow,
    sequential_walk_forward_windows,
)
from futpredict.evaluation.walk_forward import DEFAULT_INITIAL_TRAIN_SEASONS
from futpredict.models.tuned_elo import (
    MIN_TUNING_MATCHES,
    TUNED_ELO_MODEL_NAME,
    TunedEloModel,
)


def tuned_elo_walk_forward_windows(
    matches: Sequence[MatchResult],
    *,
    start_season: str,
    end_season: str,
    initial_train_seasons: int = DEFAULT_INITIAL_TRAIN_SEASONS,
    seasons: Sequence[str] | None = None,
    min_tuning_matches: int = MIN_TUNING_MATCHES,
) -> list[SequentialWindow]:
    """Ventanas evaluadas; de cada una salen metricas y predicciones por partido.

    Se devuelven las ventanas y no las metricas para no afinar dos veces: afinar
    es lo caro, y quien persiste necesita ambas cosas.
    """
    return sequential_walk_forward_windows(
        matches,
        build_model=lambda train: TunedEloModel.tuned(train, min_matches=min_tuning_matches),
        model_name=TUNED_ELO_MODEL_NAME,
        start_season=start_season,
        end_season=end_season,
        initial_train_seasons=initial_train_seasons,
        seasons=seasons,
    )
