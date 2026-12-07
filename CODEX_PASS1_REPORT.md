# YumaLab v1.0 · Builder pass 1

**Handoff to Antigravity.** The local MIT repository, CLI, static site and evidence are prepared for independent review. The original acceptance specification is included. Public deployment, video recording and submission follow reviewer sign-off.

## Verification

| Gate | Observed result |
| --- | --- |
| Production build | Node 22.23.5, TypeScript 5.7.3 and Vite 6.4.6 completed the CLI compile, type check and static bundle. |
| Vitest | **73/73 passed** across engine, scenario, policy, snapshot and CLI process tests. Includes 600 seeded fuzz networks and both extreme κ values. |
| Every default epoch | 5 scenarios × 3 variants × 60 epochs = **900 epochs**. Maximum observed absolute error in total emissions was **2.8422 × 10⁻¹⁴ τ** on a 100 τ budget. |
| CLI policy | Starter policy passes 5/5 candidate scenarios with status 0. Stricter policy exits 1 with both reports present. Invalid input exits 2. |
| Installable executable | Installed the built npm tarball into a fresh temporary prefix. Its `node_modules/.bin/yumalab` scaffolded both files and passed the full audit. |
| Playwright | **8/8 passed** on cached Chromium 159.0.8154.6, revision 1255. All three tabs exercised at 1440×900, 1280×800 and 390×844. No observed browser console errors, page errors, third-party requests or horizontal page overflow. |
| Export reproducibility | In the browser, changed scenario, κ, epochs, alpha low and policy. Executed the copied command in a fresh directory. Both JSON and Markdown matched the downloaded files byte-for-byte. |
| Live update timing | Eight input events, including a synchronous layout read, took **10.1–24.0 ms** in the final production Chromium run. Engine time ranged from 2.7–15.6 ms. Four additional snapshot injection changes took 4.3–8.7 ms and four CI threshold changes took 1.5–2.3 ms. Measurements use this local test host and the bundled inputs. |
| Pages artifact | `yumalab-web.zip` is **25,998 bytes**. Checked ZIP CRC and byte equivalence to `dist/`. Served an extracted copy under `/yumalab/`, including relative assets, then took the browser offline and used all three tabs. Four initial local requests, zero additional requests. |
| Git and secrets | Local `main` repository, no configured remotes. Gitleaks 8.30.1 reported **no leaks found** for `~/.local/bin/gitleaks git --redact --no-banner .`. |

ZIP SHA-256 is `77526aa91993b026905646efcf126320bc7d6fb9b351fb168adeb02324a01200`.

## Mathematical results

All comparisons use 60 epochs, seed 52, κ = 0.50 and 100 τ per epoch. Each table cell gives **classic attack → configured defense**. The defense uses 0.70–0.90 liquid update bounds, steepness 1000 and a three-epoch reveal lag. Capture is a share of the affected pool. Retention measures cumulative per-miner payout against the all-honest baseline.

| Scenario | Copier/stale yield per τ | Attacker capture | Honest miner retention | Honest validator pool share | Policy |
| --- | ---: | ---: | ---: | ---: | --- |
| Weight-copying | 1.1850× → 0.8603× | 31.47% → 24.72% | 98.04% → 98.85% | 68.53% → 75.28% | FAIL → PASS |
| Sybil flood | — | 7.44% → 7.44% | 97.80% → 97.80% | 93.93% → 95.97% | PASS → PASS |
| Validator collusion | — | 38.76% → 38.76% | 87.64% → 87.64% | 76.15% → 75.97% | PASS → PASS |
| Stale validator | 0.7880× → 0.6532× | 12.99% → 10.91% | 98.56% → 98.56% | 87.01% → 89.09% | PASS → PASS |
| Custom lab | 1.1360× → 0.7692× | 16.13% → 16.34% | 96.78% → 97.40% | 73.74% → 80.34% | FAIL → PASS |

| Scenario | Capture / entitlement | Mean emission Gini | Final emission Nakamoto |
| --- | ---: | ---: | ---: |
| Weight-copying | 1.124× → 0.883× | 0.3506 → 0.3572 | 5 → 4 |
| Sybil flood | 1.270× → 1.270× | 0.5127 → 0.5209 | 3 → 3 |
| Validator collusion | 1.419× → 1.419× | 0.3987 → 0.4056 | 4 → 4 |
| Stale validator | 0.812× → 0.682× | 0.3621 → 0.3802 | 4 → 4 |
| Custom lab | 1.210× → 1.414× | 0.3790 → 0.3924 | 4 → 4 |

**Isolating the two defenses.** On the copier fixture, classic/no lag produces 1.1850×, Liquid Alpha alone produces 1.1825×, classic with lag 3 produces 0.9486×, and the combination produces 0.8603×. The lag accounts for most of the observed change. This seed was selected for a legible demonstration. In the collusion and Sybil fixtures the submitted weight paths are identical across the two adversarial variants, so miner outcomes coincide. The mixed fixture improves copier yield alignment while the sponsored miner takes a slightly larger share.

## Snapshot results

The bundled inputs are synthetic, anonymized SN1-style and SN19-style fixtures. The injection replay is conditional on the lab’s specified shock and a 15% injected stake share.

| Fixture | UIDs | Stake Gini | Nakamoto | Top three stake | Copier dividends, classic → defended |
| --- | ---: | ---: | ---: | ---: | ---: |
| SN1 text prompting | 24 | 0.7811 | 3 | 63.26% | 17.97% → 15.74% |
| SN19 vision inference | 20 | 0.8314 | 2 | 81.15% | 16.49% → 15.29% |

## Reviewer inspection points

- The highest stake-supported weight implements the Subtensor boundary convention, including exact-half ties. Confirm the 60/40 hand vector, column normalization, raw liquid carry and stake placement in the tests. Normalized clipped rank sets miner incentive. The trust sigmoid is a separate observable. [Model and upstream references](MATH.md)
- Zero-stake, all-zero-weight and fixed-alpha endpoint cases use documented deterministic payout fallbacks. Missing history before the four fixture warm-up epochs produces a zero copier row. A ratio with zero entitlement is null. Inapplicable policy rules are omitted from a scenario’s check list.
- The comparisons use floating-point epoch mechanics with a fixed owner take. They omit runtime fixed-point storage, validator permit elections, block-level reveal scheduling and dynamic TAO exchange. Single-block replay does not establish that a live validator copies weights.
- Inspect the two copier rows at the top of the desktop table, the epoch-15 chart marker, the snapshot stake matrix, editable CI verdicts and the mobile settings disclosure. The saved images are viewport screenshots of the running production bundle. [Desktop lab](evidence/desktop-lab.png) · [Snapshot](evidence/desktop-snapshot.png) · [CI and math](evidence/desktop-ci.png) · [Mobile lab](evidence/mobile-lab.png)

## Reproduce from the repository root

```sh
npm ci
npm test
npm run test:e2e
node dist-cli/cli.js simulate --scenario weight-copying --compare-defense --out /tmp/yuma-run.json
node dist-cli/cli.js audit --policy examples/policy.yaml --out /tmp/yuma-audit.json
node dist-cli/cli.js inspect-snapshot examples/snapshots/sn19-vision-inference.json
~/.local/bin/gitleaks git --redact --no-banner .
```
