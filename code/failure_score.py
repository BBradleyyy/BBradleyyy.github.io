"""How often have companies with accounts like these gone bankrupt?

A small, self-contained piece of SignalNorth by Bradley Kakiz. The weights in failure_card.json were
fitted on 52,457 US and Canadian annual reports with 477 failures, the US ones checked against their filings. They were
tested by predicting every year from 2014 to 2025 with a model fitted only on the years before it.

    ratios(year, before)   15 accounting ratios from one year's figures, $ millions
    score(ratios)          the chance of bankruptcy within a year: a logit, each ratio clipped to the
                           range seen in the data, a missing one replaced by the median
    over_hold(chances)     yearly chances joined up: 1 - (1 - p1)(1 - p2)...

It reads accounts only: no prices, no covenants, no maturity dates. Education, not a credit rating.
"""
from __future__ import annotations

import json
from math import exp, log
from pathlib import Path
from typing import Any, Dict, List, Optional

LABELS = {
    "wcta": "Working capital / assets", "reta": "Retained earnings / assets",
    "ebitta": "EBIT / assets", "beql": "Equity / liabilities", "tlta": "Liabilities / assets",
    "clca": "Current liabilities / current assets", "nita": "Net income / assets",
    "cfotl": "Operating cash flow / liabilities", "cashta": "Cash / assets",
    "icov": "EBIT / interest", "log_assets": "Size: log of assets, $ millions",
    "oeneg": "Liabilities above assets (1 = yes)", "intwo": "Losses two years running (1 = yes)",
    "chin": "Change in net income", "rev_growth": "Revenue growth",
    "log_age": "Age: log of 1 + years reporting"}


def card() -> Dict[str, Any]:
    return json.loads(Path(__file__).with_name("failure_card.json").read_text(encoding="utf-8"))


def _div(a, b) -> Optional[float]:
    return None if a is None or b is None or b == 0 else a / b


def ratios(y: Dict[str, Optional[float]], before: Optional[Dict[str, Optional[float]]] = None,
           age: Optional[float] = None) -> Dict[str, Optional[float]]:
    """The study's ratios from one year's figures in $ millions. A missing one stays None."""
    g, b = y.get, (before or {}).get
    ta, tl, ni, ni0 = g("assets"), g("liabilities"), g("net_income"), b("net_income")
    wc = None if g("current_assets") is None or g("current_liabilities") is None \
        else g("current_assets") - g("current_liabilities")
    cover = _div(g("ebit"), g("interest")) if g("interest") else None
    two = ni is not None and ni0 is not None
    return {
        "wcta": _div(wc, ta), "reta": _div(g("retained_earnings"), ta), "ebitta": _div(g("ebit"), ta),
        "beql": _div(g("equity"), tl), "tlta": _div(tl, ta),
        "clca": _div(g("current_liabilities"), g("current_assets")), "nita": _div(ni, ta),
        "cfotl": _div(g("cfo"), tl), "cashta": _div(g("cash"), ta),
        "icov": None if cover is None else max(-50.0, min(50.0, cover)),
        "log_assets": log(ta) if ta and ta > 0 else None,
        "oeneg": None if ta is None or tl is None else float(tl > ta),
        "intwo": float(ni < 0 and ni0 < 0) if two else None,
        "chin": (ni - ni0) / (abs(ni) + abs(ni0)) if two and (ni or ni0) else None,
        "rev_growth": _div(None if g("revenue") is None or b("revenue") is None
                           else g("revenue") - b("revenue"), b("revenue")),
        "log_age": log(1 + age) if age is not None else None}


def score(r: Dict[str, Optional[float]], c: Optional[dict] = None) -> float:
    c = c or card()
    z = c["intercept"]
    for x in c["ratios"]:
        v = r.get(x["key"])
        v = x["median"] if v is None else min(max(v, x["low"]), x["high"])
        z += x["weight"] * (v - x["mean"]) / x["spread"]
    return 1 / (1 + exp(-z))


def band(p: float, c: Optional[dict] = None) -> Dict[str, Any]:
    """The tenth of the study's test years this chance falls in, and how many of those failed."""
    bands = (c or card())["bands"]
    k = min(range(len(bands)), key=lambda i: abs(log(bands[i]["predicted"]) - log(max(p, 1e-9))))
    return {"tenth": k + 1, "of": len(bands), "failed": bands[k]["observed"], "companies": bands[k]["n"]}


def over_hold(yearly: List[float]) -> float:
    alive = 1.0
    for p in yearly:
        alive *= 1 - p
    return 1 - alive
