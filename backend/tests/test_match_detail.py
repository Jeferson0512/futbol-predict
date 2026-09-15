from __future__ import annotations

from futpredict.data.db_match_detail import recent_xg_averages


def test_recent_xg_averages_orients_by_side_and_skips_missing() -> None:
    team_id = 7
    rows = [
        (7, 1.5, 0.5),  # de local: a favor 1.5, en contra 0.5
        (3, 2.0, 1.0),  # de visita: a favor 1.0, en contra 2.0
        (7, None, None),  # sin xG: cuenta dentro de los 5 pero no promedia
    ]

    assert recent_xg_averages(rows, team_id) == (1.25, 1.25)


def test_recent_xg_averages_without_xg() -> None:
    assert recent_xg_averages([], 7) == (None, None)
    assert recent_xg_averages([(7, None, None)], 7) == (None, None)
