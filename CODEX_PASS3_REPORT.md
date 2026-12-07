# Pass 3 reviewer handoff

Gates 1–4 are implemented on the local review branch. The release opens on the copying lab and includes the interactive frontier, two archived Finney presets, the synthetic examples and the CI workbench. Visual sign-off and the Gate 5 recording belong to the Reviewer.

## Gate 1 · Safety frontier

For seed 52 and the default 60-epoch copying workload, enabling Liquid Alpha adds three passing pairs and reduces the minimum passing delay by one epoch.

| Bond mode | Passing cells | Recommended κ | Extra lag | Mean copier yield | Worst epoch yield | Attacker capture | Honest miner retention |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Classic | 30 / 48 | 0.50 | 2 | 1.02833× | 1.26765× | 28.47% | 99.28% |
| Liquid Alpha | 33 / 48 | 0.35 | 1 | 0.99712× | 1.43577× | 27.78% | 98.57% |

The policy bounds the mean yield. The JSON also gives the peak, which exceeds the mean ceiling in both recommended runs. Cells share a seeded observation sequence and each maintains independent bonds. The recommendation minimizes lag and then distance from κ = 0.50 among cells that pass every applicable rule. The sweep covers the active scenario over at most 60 epochs. Select a cell to transfer κ, lag and the displayed bond mode to the lab. [Engine](src/engine/frontier.ts) · [Selection and aggregation rules](MATH.md#safety-frontier) · [Desktop frontier](evidence/desktop-frontier.png)

Vitest compared all 480 cell results across five scenarios and two bond modes against independent full lab runs, including the per-rule values, maximum epoch yield and exact cumulative retention. CLI tests verified an empty working directory after a stdout-only sweep, a nested JSON file with explicit `--out`, and a null recommendation under an impossible policy. Playwright exercised hover, keyboard inspection, click-to-apply, policy changes and both alpha modes.

## Gate 2 · Captured Finney topology

The archive endpoint returned chain `Bittensor` and genesis `0x2f0555cc76fc2840a25a6ea3b9637146806f1f44b090c175ffde2a7e5ab36c03`. We selected pre-dTAO blocks with at least 16 eligible validators and 16 weighted destinations. The block dates describe the historical state. The capture dates record the December 2026 RPC reads.

| Default preset | Historical block | Capture UTC | Positive-stake permitted validators / weighted destinations | Stored links | File size |
| --- | --- | --- | ---: | ---: | ---: |
| SN1 | 360,000 · 2023-05-09 | 2026-12-07 05:53:53 | 16 / 244 | 4,810 | 74,592 bytes |
| SN19 | 4,500,000 · 2024-12-17 | 2026-12-07 05:54:01 | 63 / 256 | 6,400 | 92,231 bytes |

Both files contain exactly UIDs 0–255. The capturer reads TAO stake from historical `TotalHotkeyStake`, preserves raw u16 edge values and maps metagraph u16 score vectors to unit fractions. Account keys are resolved in memory. SN1 retains all positive links. SN19 retains full permitted rows and omits 8,507 links from non-permitted rows. A second RPC capture matched the numeric data for both subnets. Independent `chain_getBlockHash` and `chain_getHeader` queries confirmed both block-height/hash pairs. [Capture script](examples/capture-finney.py) · [SN1](examples/snapshots/finney-sn1.json) · [SN19](examples/snapshots/finney-sn19.json)

The heatmap ranks 16 validator rows by stake and 16 destination columns by received stake-weighted evaluations. Both full eligible graphs feed the injection replay. With 15% injected stake, mean simulated copier dividends move from 12.50% to 13.67% on SN1 and from 12.95% to 15.10% on SN19 when switching from classic to Liquid Alpha plus three epochs of lag. The defense raises copier returns on these archival shocks. These results describe a simulated replay of each captured topology. [Desktop snapshot](evidence/desktop-snapshot.png)

## Gate 3 · Subtensor parity

Eleven tests exercise max-scaled integer weight round-trips, the upper-score tie at exactly half stake, empty rows, one validator, dormant miners and both bond regimes. The seeded Liquid Alpha property test checks 1,000 triples against an independent exponential, both update branches, monotonicity, configured bounds and the direction of change with steepness.

Zero-mass incentive and dividend **scores** now stay zero. The simulator accounts for its fixed miner and validator **budgets** separately. This preserves the lab’s 41/41/18 allocation during degenerate runs. The reference vectors target pinned Rust math. Full runtime masking, storage quantization and on-chain integer settlement are outside this parity claim. [Tests](tests/subtensor-parity.test.ts) · [Reference operations and fidelity limits](MATH.md#subtensor-parity-vectors)

## Gate 4 · Verification and release

| Production check | Observed result on this host |
| --- | --- |
| Vitest | **108 / 108** passed, including 600 seeded networks, the dedicated parity suite and the CLI subprocess checks. |
| Playwright / Chromium | **13 / 13** passed across 1440×900, 1280×800 and 390×844. No page or console errors, third-party HTTP requests or document-level horizontal overflow. |
| 48-cell frontier | 94.1 ms cold engine execution. Switching OFF took 47.4 ms and switching ON took 63.3 ms, including synchronous DOM layout. |
| 256-UID audit | SN1 selection / stake edit took 23.7 / 12.4 ms. SN19 took 88.8 / 53.9 ms. Each measurement includes the 16-epoch replay and DOM layout. Both rendered 256 heatmap cells. |
| Static size | Core entry HTML, JS, CSS and icon total **58,657 bytes uncompressed**. All JavaScript across the four views totals 58,849 bytes uncompressed. All assets including auxiliary views and synthetic fixtures, excluding the two mainnet captures, total 97,092 bytes raw or 35,674 bytes with per-file gzip. |
| Release ZIP | `/home/opc/makefun-agent/yumalab-web.zip`, **97,880 bytes**, SHA-256 `6cf48475c2e503cdb3ca5a3859e7a78f9ed9fda33d030f9dca65faa6e5a702e1`. All 12 entries passed CRC and matched `dist/` byte-for-byte. |
| Extracted release | Served under `/yumalab/` with 12 same-origin startup requests. After switching Chromium offline, all four tabs, the alpha toggle and the SN19 replay worked. |
| CI and secrets | The bundled passing and vulnerable configs returned exit codes 0 and 1. Gitleaks 8.30.1 returned zero findings in Git history, the source release and the static build. |

Visual inspection and responsive tests cover the lab, frontier, snapshot and CI views. The desktop SN1 image shows the complete heatmap, axis labels, injection results and footer in the same viewport. Mobile navigation uses compact labels and the settings drawer opens independently on each tab. [Desktop lab](evidence/desktop-lab.png) · [Frontier](evidence/desktop-frontier.png) · [Snapshot](evidence/desktop-snapshot.png) · [CI](evidence/desktop-ci.png) · [Mobile lab](evidence/mobile-lab.png) · [Collusion](evidence/desktop-collusion.png)

## Reproduce

```sh
npm ci
npm test
npm run test:e2e
node dist-cli/cli.js sweep --scenario weight-copying --out /tmp/frontier.json
node dist-cli/cli.js inspect-snapshot examples/snapshots/finney-sn1.json
gitleaks git --redact --no-banner .
gitleaks dir --redact --no-banner dist
```
