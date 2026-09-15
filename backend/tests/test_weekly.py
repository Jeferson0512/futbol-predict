from __future__ import annotations

import types
from datetime import UTC, datetime
from typing import Any

import pytest

from futpredict.data.football_data_uk_catalog import (
    DEFAULT_BIG_FIVE_END_SEASON,
    current_season_code,
)
from futpredict.domain.matches import MatchResult
from futpredict.jobs import weekly

_ALL_STEP_HELPERS = (
    "_ingest_results",
    "_ingest_espn",
    "_ingest_xg",
    "_rebuild_elo",
    "_rebuild_features",
    "_walk_forward_metrics",
    "_goals_walk_forward",
    "_altitude_walk_forward",
    "_tuned_elo_walk_forward",
    "_freeze_walk_forward_predictions",
    "_evaluate_predictions",
    "_build_calibration_bins",
    "_promote_champion",
    "_freeze_future_predictions",
    "_backup_database",
)


def test_plan_weekly_steps_order_with_ingest_and_future() -> None:
    assert weekly.plan_weekly_steps() == [
        "ingest_results",
        "ingest_espn",
        "ingest_xg",
        "rebuild_elo",
        "rebuild_features",
        "walk_forward_metrics",
        "goals_walk_forward",
        "altitude_walk_forward",
        "tuned_elo_walk_forward",
        "freeze_walk_forward_predictions",
        "evaluate_predictions",
        "build_calibration_bins",
        "promote_champion",
        "freeze_future_predictions",
        "backup_database",
    ]


def test_plan_weekly_steps_can_skip_ingest_and_future() -> None:
    steps = weekly.plan_weekly_steps(
        include_ingest=False,
        include_espn_ingest=False,
        include_xg_ingest=False,
        include_future=False,
    )
    assert "ingest_results" not in steps
    assert "ingest_espn" not in steps
    assert "ingest_xg" not in steps
    assert "freeze_future_predictions" not in steps
    assert steps[0] == "rebuild_elo"
    assert steps[-1] == "backup_database"


def test_plan_daily_steps_is_light() -> None:
    steps = weekly.plan_daily_steps()
    # El diario refresca y evalua, pero no re-entrena ni baja football-data.
    assert steps == [
        "ingest_espn",
        "rebuild_elo",
        "rebuild_features",
        "evaluate_predictions",
        "freeze_future_predictions",
        "backup_database",
    ]
    for skip in ("walk_forward_metrics", "build_calibration_bins", "promote_champion", "ingest_xg"):
        assert skip not in steps


def test_daily_pipeline_config_disables_training() -> None:
    cfg = weekly.daily_pipeline_config()
    assert cfg.include_training is False
    assert cfg.include_ingest is False
    assert cfg.include_espn_ingest is True
    assert cfg.include_xg_ingest is False
    assert cfg.include_future is True
    # El diario tambien respalda: congela predicciones que no se pueden rehacer.
    assert cfg.include_backup is True


def test_plan_weekly_steps_can_skip_backup() -> None:
    steps = weekly.plan_weekly_steps(include_backup=False)

    assert "backup_database" not in steps
    assert steps[-1] == "freeze_future_predictions"


def test_run_weekly_pipeline_continues_when_backup_fails(monkeypatch: Any) -> None:
    calls: list[str] = []
    _patch_all_steps(monkeypatch, calls)

    def boom(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("pg_dump missing")

    monkeypatch.setattr(weekly, "_backup_database", boom)
    session = types.SimpleNamespace(rollback=lambda: calls.append("rollback"))

    results = weekly.run_weekly_pipeline(session, dry_run=True, logger=lambda _msg: None)  # type: ignore[arg-type]

    by_name = {result.name: result for result in results}
    # El backup es el ultimo paso y es best-effort: queda registrado como error
    # pero no invalida el trabajo ya commiteado del pipeline.
    assert by_name["backup_database"].status == "error"
    assert by_name["freeze_future_predictions"].status == "dry-run"


def _patch_all_steps(monkeypatch: Any, calls: list[str]) -> None:
    for name in _ALL_STEP_HELPERS:
        step_name = name

        def fake(*_args: Any, _step_name: str = step_name, **_kwargs: Any) -> str:
            calls.append(_step_name)
            return "ok"

        monkeypatch.setattr(weekly, name, fake)


def test_run_weekly_pipeline_runs_all_steps_in_order(monkeypatch: Any) -> None:
    calls: list[str] = []
    _patch_all_steps(monkeypatch, calls)
    session = types.SimpleNamespace(rollback=lambda: calls.append("rollback"))

    results = weekly.run_weekly_pipeline(session, dry_run=True, logger=lambda _msg: None)  # type: ignore[arg-type]

    assert [result.name for result in results] == weekly.plan_weekly_steps()
    assert all(result.status == "dry-run" for result in results)
    assert calls[:-1] == list(_ALL_STEP_HELPERS)
    assert calls[-1] == "rollback"


def test_run_weekly_pipeline_wraps_step_errors(monkeypatch: Any) -> None:
    calls: list[str] = []
    _patch_all_steps(monkeypatch, calls)

    def boom(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("boom")

    monkeypatch.setattr(weekly, "_walk_forward_metrics", boom)
    session = types.SimpleNamespace(rollback=lambda: calls.append("rollback"))

    with pytest.raises(weekly.WeeklyPipelineError) as exc_info:
        weekly.run_weekly_pipeline(session, dry_run=True, logger=lambda _msg: None)  # type: ignore[arg-type]

    assert exc_info.value.step == "walk_forward_metrics"
    # No debe continuar despues del paso fatal que falla.
    assert "_freeze_walk_forward_predictions" not in calls
    assert "rollback" not in calls


def test_run_weekly_pipeline_continues_when_ingest_fails(monkeypatch: Any) -> None:
    calls: list[str] = []
    _patch_all_steps(monkeypatch, calls)

    def boom(*_args: Any, **_kwargs: Any) -> str:
        raise RuntimeError("network down")

    monkeypatch.setattr(weekly, "_ingest_results", boom)
    session = types.SimpleNamespace(rollback=lambda: calls.append("rollback"))

    results = weekly.run_weekly_pipeline(session, dry_run=True, logger=lambda _msg: None)  # type: ignore[arg-type]

    by_name = {result.name: result for result in results}
    # La ingesta es best-effort: queda registrada como error pero el resto corre.
    assert by_name["ingest_results"].status == "error"
    assert "_rebuild_elo" in calls
    assert "_freeze_future_predictions" in calls
    assert calls[-1] == "rollback"


def test_serving_range_reaches_current_season_without_touching_training_range() -> None:
    cfg = weekly.WeeklyPipelineConfig()
    # Elo/features que ve el usuario llegan a la temporada en curso; los backtests no.
    assert cfg.serving_end_season == current_season_code()
    assert cfg.end_season == DEFAULT_BIG_FIVE_END_SEASON


def test_rebuild_elo_and_features_use_serving_range(monkeypatch: Any) -> None:
    captured: dict[str, dict[str, Any]] = {}

    def fake_elo_loader(_session: Any, **kwargs: Any) -> list[Any]:
        captured["elo"] = kwargs
        return []

    def fake_feature_loader(_session: Any, **kwargs: Any) -> list[Any]:
        captured["features"] = kwargs
        return []

    monkeypatch.setattr(weekly, "load_elo_matches_from_db", fake_elo_loader)
    monkeypatch.setattr(weekly, "load_feature_matches_from_db", fake_feature_loader)
    cfg = weekly.WeeklyPipelineConfig(end_season="2526", serving_end_season="2627")

    weekly._rebuild_elo(None, cfg, ["E0"], datetime(2026, 9, 14, tzinfo=UTC), dry_run=True)  # type: ignore[arg-type]
    weekly._rebuild_features(None, cfg, ["E0"], dry_run=True)  # type: ignore[arg-type]

    for loader in ("elo", "features"):
        assert captured[loader]["start_season"] == cfg.start_season
        assert captured[loader]["end_season"] == "2627"


def _result(division: str, season: str) -> MatchResult:
    return MatchResult(
        kickoff_utc=datetime(2026, 9, 14, tzinfo=UTC),
        season=season,
        division=division,
        home_team="Local",
        away_team="Visita",
        home_goals=1,
        away_goals=0,
        outcome="H",
    )


def test_calendar_leagues_reach_2027_but_big_five_stay_in_training_range() -> None:
    """En enero de 2027 Peru, Brasil y Argentina deben sumar su temporada 2027."""
    cfg = weekly.WeeklyPipelineConfig(end_season="2526", serving_end_season="2627")
    matches = [
        _result("E0", "2526"),
        _result("E0", "2627"),
        _result("PER1", "2026"),
        _result("PER1", "2027"),
    ]

    by_division = weekly.walk_forward_matches_by_division(matches, cfg)

    # La temporada europea a medias no entra en metricas ni campeones.
    assert [match.season for match in by_division["E0"]] == ["2526"]
    assert [match.season for match in by_division["PER1"]] == ["2026", "2027"]


@pytest.mark.parametrize(
    "step",
    ["_goals_walk_forward", "_altitude_walk_forward", "_tuned_elo_walk_forward"],
)
def test_league_walk_forwards_load_until_current_season(monkeypatch: Any, step: str) -> None:
    captured: dict[str, Any] = {}

    def fake_loader(_session: Any, **kwargs: Any) -> list[MatchResult]:
        captured.update(kwargs)
        return []

    monkeypatch.setattr(weekly, "load_match_results_from_db", fake_loader)
    cfg = weekly.WeeklyPipelineConfig(end_season="2526", serving_end_season="2627")

    detail = getattr(weekly, step)(None, cfg, ["PER1", "BRA1"], dry_run=True)

    assert captured["end_season"] == "2627"
    assert "sin ventanas evaluables" in detail


def test_train_seasons_depend_on_the_kind_of_league() -> None:
    cfg = weekly.WeeklyPipelineConfig(initial_train_seasons=3, calendar_initial_train_seasons=2)

    assert cfg.train_seasons_for("E0") == 3
    assert cfg.train_seasons_for("PER1") == 2
