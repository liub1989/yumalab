# YumaLab · HackQuest submission draft

**Track 2 — Developer Tools & Infrastructure · 2026 Bittensor Global Hackathon**

**One line.** Test who a subnet pays before putting its incentive policy on chain.

Subnet operators set stake thresholds, bond persistence and reveal intervals without an easy way to see their combined effect across epochs. A validator can copy a public benchmark and still collect dividends. An emission chart can look healthy while individual honest miners lose rewards.

YumaLab gives engineers one deterministic TypeScript engine behind an offline browser workbench and an installable CLI. Compare a fully honest subnet, classic Yuma2 under attack and a configurable Liquid Alpha defense. Inspect each UID, carry the same settings into a shell, and gate a pull request on a measured payout threshold.

**One-minute walkthrough**

1. Open the copying preset. Two validators hold 28% of stake and earn 31.47% of classic validator dividends.
2. Inspect the delayed-copy trajectory after the miner joins at epoch 15. The configured defense lowers mean copier yield from 1.185× to 0.860× honest yield per unit of stake. Honest miner retention rises from 98.04% to 98.85% in this fixture.
3. Open **Safety Frontier**. Across all five adversarial scenarios simultaneously (48 `κ × commit_reveal_lag` cells), **19 of 48 cells pass** under the starter policy, pinpointing the minimal-friction safe point at **κ = 0.55 and a 2-epoch lag** (clicking any cell applies it live to the lab; toggling Liquid Alpha shows the safe frontier shift in < 100 ms).
4. Open **Metagraph Snapshot Audit** on the archived **256-UID Finney Mainnet SN19** metagraph (Block 4,500,000, 4.35M τ active stake across 63 validators). Inspect the ranked 16×16 weight matrix, stake Gini, Nakamoto coefficient, signed copier excess-yield deltas, and the 6-line Python `bittensor` SDK export bridge.
5. Raise the minimum retention rule in CI Policy & Math. Inspect the failing scenarios, copy the YAML and run the same audit in CI.

| Track contribution | Submission evidence |
| --- | --- |
| Bittensor-specific infrastructure | Majority-stake clipping, classic and liquid bond states, commit-reveal observation delay and metagraph replay. |
| Developer adoption | Six CLI commands including a reproducible policy sweep, a live SDK export bridge, starter files, machine-readable reports, failure exit codes and a working GitHub Actions example. |
| Technical verification | Pinned Subtensor vectors, 1,000 seeded Liquid Alpha checks, 480 sweep-cell comparisons against full simulations and desktop/mobile evidence. |
| Usability and openness | Inspectable UID payouts, accessible chart controls, MIT source and a static offline-capable build. |

The audit ships real, anonymized Finney SN1 and SN19 captures alongside synthetic teaching fixtures. Each archive includes its historical block hash and capture time. The copier injection measures a controlled workload change on those observed edges. [Pass 3 report](CODEX_PASS3_REPORT.md) · [Math reference](MATH.md)
