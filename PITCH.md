# YumaLab · HackQuest submission draft

**Track 2 — Developer Tools & Infrastructure · 2026 Bittensor Global Hackathon**

**One line.** Test who a subnet pays before putting its incentive policy on chain.

Subnet operators set stake thresholds, bond persistence and reveal intervals without an easy way to see their combined effect across epochs. A validator can copy a public benchmark and still collect dividends. An emission chart can look healthy while individual honest miners lose rewards.

YumaLab gives engineers one deterministic TypeScript engine behind an offline browser workbench and an installable CLI. Compare a fully honest subnet, classic Yuma2 under attack and a configurable Liquid Alpha defense. Inspect each UID, carry the same settings into a shell, and gate a pull request on a measured payout threshold.

**One-minute walkthrough**

1. Open the copying preset. Two validators hold 28% of stake and earn 31.47% of classic validator dividends.
2. Inspect the delayed-copy trajectory after the miner joins at epoch 15. The configured defense lowers mean copier yield from 1.185× to 0.860× honest yield per unit of stake. Honest miner retention rises from 98.04% to 98.85% in this fixture.
3. Switch to Snapshot Audit and inject a copier into an uploaded metagraph. Compare its payout with the stake it supplies.
4. Raise the minimum retention rule in CI Policy & Math. Inspect the failing scenarios, copy the YAML and run the same audit in CI.

| Track contribution | Submission evidence |
| --- | --- |
| Bittensor-specific infrastructure | Majority-stake clipping, classic and liquid bond states, commit-reveal observation delay and metagraph replay. |
| Developer adoption | Five CLI commands, a live SDK export bridge, starter files, machine-readable reports, failure exit codes and a working GitHub Actions example. |
| Technical verification | Hand-calculated epoch vectors, conservation fuzzing, deterministic browser/CLI comparison and recorded desktop/mobile layouts. |
| Usability and openness | Inspectable UID payouts, accessible chart controls, MIT source and a static offline-capable build. |

The bundled snapshots are illustrative fixtures. Seeded results measure a chosen workload. Actual subnet operators can supply their own topology and thresholds. The builder evidence and math reference accompany the submission. [Verification](CODEX_PASS2_REPORT.md) · [Math reference](MATH.md)
