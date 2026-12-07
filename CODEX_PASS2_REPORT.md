# YumaLab · Pass 2 verification

All six findings in the independent review are addressed. Four of the five recommended defenses take a failing fixture through the starter policy. The stale-validator fixture passes the retention rule in both configurations and pays the stale validator less under faster bond adaptation.

## Scenario results

Each cell shows the vulnerable attack followed by the recommended defense. All five runs use seed 52, 60 epochs and 100 τ per epoch. The reference evaluates every UID honestly under its scenario’s vulnerable settings. Both adversarial runs share that reference, the same stake vector and the same benchmark draws. [Experiment definitions](MATH.md#experiment-design)

| Scenario | κ | Extra reveal lag | Copier/stale yield per τ | Attacker pool share | Honest miner retention | Policy |
| --- | --- | --- | --- | --- | --- | --- |
| weight-copying | 0.50 → 0.50 | 0 → 3 | 1.18501× → 0.86027× | 31.4679% → 24.7200% | 98.0400% → 98.8509% | FAIL → PASS |
| sybil-flood | 0.30 → 0.55 | 0 → 0 | — | 31.7266% → 11.9883% | 72.3964% → 93.3267% | FAIL → PASS |
| validator-collusion | 0.35 → 0.60 | 0 → 0 | — | 40.2511% → 34.9302% | 83.3176% → 90.7373% | FAIL → PASS |
| stale-validator | 0.50 → 0.50 | 0 → 0 | 0.78804× → 0.66289× | 12.9918% → 11.0429% | 98.5551% → 98.5551% | PASS → PASS |
| custom-lab | 0.40 → 0.55 | 0 → 3 | 1.18833× → 0.76858× | 16.3451% → 16.1690% | 95.4091% → 95.6563% | FAIL → PASS |

All vulnerable presets use classic bonds with a 0.10 update rate. The recommended presets use Liquid Alpha with bounds 0.70–0.90, except stale-validator at 0.85–0.95. Copier capture is a share of validator dividends. Sybil, collusion and mixed-fixture capture are shares of miner incentives.

- The 35% Sybil sponsor clears κ = 0.30 alone. At κ = 0.55, independent validators cap its submitted weights. Sybil share falls below the 15% ceiling.
- The colluding validators hold 38%. Raising κ from 0.35 to 0.60 moves retention above the 85% floor. Affiliates still earn more than their 28.05% mean quality share. Tests change κ and the bond rule independently and compare every epoch of miner incentives in both fixtures.
- The sponsor and ring fixtures model independent validators running similar benchmarks, with noise multiplier 0.50 + U². The other fixtures retain 0.015 + U². The epoch solver, emission split and policy thresholds are shared across these experiments.
- The stale validator keeps its twelve-epoch refresh cycle in both variants. Changing its bond update lowers its yield per unit of stake while miner incentives stay equal. In the mixed fixture, the mean sponsored-miner share falls slightly. Its mean per-epoch capture/quality ratio rises from 1.29939× to 1.41343× because the denominator varies by epoch.

<details>
<summary>Full-precision policy and capture measurements</summary>

These are the binary64 values serialized by the CLI. Shares and retention are fractions. The yield column applies to copiers and stale validators.

| Scenario | Variant | Yield ratio | Capture | Retention | Honest validator dividend share |
| --- | --- | ---: | ---: | ---: | ---: |
| weight-copying | attack | 1.1850057732723773 | 0.3146789279833557 | 0.9803995820704031 | 0.685321072016644 |
| weight-copying | defended | 0.8602708151840528 | 0.24719985719778134 | 0.9885086950940264 | 0.7528001428022186 |
| sybil-flood | attack | — | 0.3172663532725097 | 0.72396428988211 | 0.5982504016741461 |
| sybil-flood | defended | — | 0.11988328258606931 | 0.9332674277737398 | 0.8366853460056426 |
| validator-collusion | attack | — | 0.40251066122119766 | 0.8331755843778329 | 0.6443828987719112 |
| validator-collusion | defended | — | 0.349301874334587 | 0.9073731628633289 | 0.6799802635119132 |
| stale-validator | attack | 0.7880439014777251 | 0.1299178188101087 | 0.9855512209120476 | 0.8700821811898914 |
| stale-validator | defended | 0.6628941438779106 | 0.11042900997042482 | 0.9855512209120476 | 0.8895709900295751 |
| custom-lab | attack | 1.1883271687491066 | 0.16345107035226955 | 0.9540907805100415 | 0.7328397737433882 |
| custom-lab | defended | 0.7685821150627624 | 0.16168987697494946 | 0.9565626284335794 | 0.8040215741093788 |

</details>

## CLI and workbench

- A simulation without a subnet file uses the selected recommendation. An explicit subnet file supplies the audit candidate for every scenario. With the bundled policy, `examples/subnet.yaml` passed all five scenarios and exited 0. `examples/vulnerable-subnet.yaml` failed four and exited 1. Subprocess tests enumerate the working directory after simulation, passing audit and failing audit. All three leave it empty. An explicit output path produces the requested JSON and sibling Markdown.
- The lab shows the applicable stake or quality entitlement and the active retention floor. KPI colors reflect threshold breaches, excess relative to the displayed benchmark, regressions and improvements. The four telemetry group buttons work alongside sorting, variant selection and the detailed role filter. Desktop checks found five complete rows at 1440×900 and four at 1280×800. Narrow plots reserve eight extra pixels for Y-axis labels.
- The Snapshot tab, CLI and README share the same six-line SDK bridge. A live export with Python 3.11 and Bittensor 10.5.0 returned Finney SN1 block **9,667,003**, **256 UIDs** and a **256 × 256** weight matrix. Both the CLI and the browser imported that file and ran the sixteen-epoch replay. The bridge exports the SDK’s validator trust vector in the `trust` field. The live file was used for verification. The two bundled demonstration snapshots remain synthetic.

## Verification and release

| Check | Observed result |
| --- | --- |
| Production build | Node 22.23.5, TypeScript 5.7.3 and Vite 6.4.6 built the CLI and static site. |
| Vitest | 88/88 passed, including the existing reference vectors, deterministic comparisons, 600 fuzz networks and new scenario, entitlement and CLI tests. |
| Emission conservation | Across 5 presets × 3 variants × 60 epochs, maximum absolute total-budget residual was 2.842170943040401 × 10⁻¹⁴ τ. |
| Playwright | 11/11 passed on Chromium. Browser JSON and Markdown matched the copied CLI command byte-for-byte. Eight live updates, including layout, took 10.4–17.2 ms on this host. |
| Release ZIP | `yumalab-web.zip`, 27,746 bytes, SHA-256 `7b1be16b019fd5802b3ccc4ca52002fe046d904e76672360c31db2208cbaf5bb`. All four entries passed CRC and matched `dist/` byte-for-byte. An extracted copy under `/yumalab/` served four local startup requests. With the browser offline, all three tabs worked, including live-snapshot import and report download. |
| Git and secrets | One root commit on local `main` with author and committer `liub1989 <liub1989@users.noreply.github.com>`. The former identity and its checkout paths were removed from repository records. Git objects and local metadata were checked after reflog expiration and pruning. Gitleaks 8.30.1 found zero leaks in history, the release source tree and the static build. |

The five viewport captures come from the production Playwright run. [Desktop lab](evidence/desktop-lab.png) · [Collusion defense](evidence/desktop-collusion.png) · [Snapshot](evidence/desktop-snapshot.png) · [CI](evidence/desktop-ci.png) · [Mobile lab](evidence/mobile-lab.png)

## Reproduce

```sh
npm ci
npm test
npm run test:e2e
node dist-cli/cli.js simulate --scenario validator-collusion --compare-defense
node dist-cli/cli.js audit --policy examples/policy.yaml --config examples/subnet.yaml
node dist-cli/cli.js audit --policy examples/policy.yaml --config examples/vulnerable-subnet.yaml
gitleaks git --redact --no-banner .
```
