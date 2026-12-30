# Code sample: the failure score

One small part of [SignalNorth](https://bradleykakiz.com/signalnorth.html), my modelling platform. It
answers a lender's question: how often have companies with accounts like these gone bankrupt?

| File | What it is |
|---|---|
| `failure_score.py` | The ratios and the score, in plain Python |
| `failure_card.json` | The weights, the data behind them and the test results |
| `test_failure_score.py` | The tests |

## How it was built

- **Data:** 52,457 annual reports from 7,565 US and Canadian companies, from SEC filings. Each figure is the one first
  reported, never a later correction, so the model only sees what was public that day.
- **Failures:** 477 bankruptcies and court protections. Each US one was checked against its filing, because about one in twenty was
  mislabelled or was a subsidiary's.
- **Test:** each year from 2014 to 2025 was predicted using only earlier years.

## How well it works

| | This model | Altman Z'' |
|---|---|---|
| Chance that a company that failed ranks as riskier than one that did not | 86% | 69% |
| Failures found in the riskiest tenth of companies | 60% | 32% |

In its riskiest tenth it predicted that 6.7% would fail; 5.9% did.

## What it cannot do

It reads accounts only: no share prices, covenants or loan maturities. Banks, insurers, funds, property
trusts and companies with under $10 million of assets were left out. It covers bankruptcies, not missed
payments or debt swaps. It is a study for education, not a credit rating or advice.

## Use

```python
from failure_score import ratios, score
score(ratios({"assets": 1000, "liabilities": 600, "equity": 400, "ebit": 90, "interest": 30}))
```

The full source of SignalNorth is available on request.
