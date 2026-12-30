"""Run with: pytest"""
import pytest

import failure_score as S

STRONG = dict(assets=1000, liabilities=300, equity=700, current_assets=400, current_liabilities=150,
              retained_earnings=450, ebit=160, interest=5, net_income=115, cfo=150, cash=120, revenue=1200)
WEAK = dict(assets=1000, liabilities=1150, equity=-150, current_assets=200, current_liabilities=450,
            retained_earnings=-900, ebit=-140, interest=90, net_income=-230, cfo=-80, cash=20, revenue=700)


def test_a_weak_company_scores_far_above_a_strong_one():
    strong = S.score(S.ratios(STRONG, STRONG))
    weak = S.score(S.ratios(WEAK, WEAK))
    assert 0 < strong < 0.005 < 0.05 < weak < 1


def test_a_missing_ratio_takes_the_median():
    c = S.card()
    assert S.score({}, c) == pytest.approx(S.score({x["key"]: x["median"] for x in c["ratios"]}, c))


def test_an_extreme_ratio_is_clipped():
    r = S.ratios(STRONG, STRONG)
    assert S.score(dict(r, beql=1e6)) == S.score(dict(r, beql=1e9))


def test_yearly_chances_join_up():
    assert S.over_hold([0.1, 0.1]) == pytest.approx(0.19)
