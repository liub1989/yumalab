# YumaLab

**An offline incentive workbench for Bittensor subnet engineers.** Replay weight copying, Sybil entry, collusion and stale evaluations against the same seeded workload. Inspect who receives each epoch’s TAO budget, then turn acceptable losses into a CI policy.

In the bundled 60-epoch copying experiment, two validators hold 28% of stake. With classic bonds they earn 31.47% of validator dividends. Liquid Alpha and a three-epoch reveal lag bring that share to 24.72%. Change the seed or either defense to test how much of this result carries over to another workload.

![Adversarial Lab comparing attack and defended payouts](evidence/desktop-lab.png)

## Try it in a minute

Use Node.js 22 or later. From the repository root run

```sh
npm ci
npm run build
npm run yumalab -- simulate --scenario weight-copying --compare-defense --out /tmp/copying.json
npm run yumalab -- audit --policy examples/policy.yaml --out /tmp/policy-audit.json
npm run preview
```

Open the local URL printed by Vite. The workbench starts on **Weight-Copying Cartel**. Compare the verdicts, toggle **Defense applied**, then use **Apply Recommended Defense** to restore Liquid Alpha and lag. Hover over an epoch or focus the chart and use the arrow keys. Select **Attackers** in the final-epoch table to inspect UID 004 and UID 005. **Copy CLI Command** includes every subnet parameter and any edited policy.

For a shell command in your own checkout, run `npm link` after building. For live editing, run `npm run dev`. A local package tarball can also run through npx.

```sh
npm pack
npx --yes --package ./yumalab-1.0.0.tgz yumalab scenarios
```

## CLI

| Command | Result |
| --- | --- |
| `yumalab scenarios` | List all five deterministic experiments. |
| `yumalab init ./my-subnet` | Create a starter subnet and policy without overwriting existing files. |
| `yumalab simulate --scenario sybil-flood --config my-subnet/subnet.yaml --compare-defense --out run.json` | Print baseline, attack, defended and changes. Write all three trajectories and the Markdown report. |
| `yumalab audit --policy my-subnet/policy.yaml --out ci.json` | Evaluate all five candidate runs, print observed values, save JSON and Markdown. |
| `yumalab inspect-snapshot examples/snapshots/sn19-vision-inference.json --copier-share 0.15 --out sn19.json` | Analyze stake concentration and replay a synthetic copier on the supplied topology. |

`node dist-cli/cli.js` and `npm run yumalab --` accept the same arguments. A subnet file beside the policy is loaded automatically. Explicit `--config` takes precedence. Flags override file entries. For example, append `--seed 7 --epochs 90 --kappa 0.55 --liquid-alpha-enabled false --commit-reveal-lag 0` to evaluate a different candidate. Config and policy files accept YAML or JSON. Compare the controls in [examples/subnet.yaml](examples/subnet.yaml) and [examples/policy.yaml](examples/policy.yaml).

A simulation report includes the seed, full parameter set per variant, role assignments, aggregate metrics, epoch metrics and final matrices. Both commands print to stdout by default. Use `--out path/run.json` to save that JSON file and its sibling `path/run.md`. Simulation exits successfully when it produces a report, even when its candidate violates policy. **Audit exits 0 for PASS, 1 for FAIL and 2 for invalid input.**

Selecting another lab scenario loads its vulnerable settings. **Apply Recommended Defense** changes the candidate and keeps the classic attack and all-honest reference fixed. In the CLI, `simulate` defaults to the selected scenario’s recommendation when there is no subnet file. An audit tests the supplied subnet across all five workloads. For example, these commands use the same starter policy and return 0 and 1 respectively.

```sh
yumalab audit --policy examples/policy.yaml --config examples/subnet.yaml
yumalab audit --policy examples/policy.yaml --config examples/vulnerable-subnet.yaml
```

## CI policy

```yaml
max_copier_advantage: 1.05
max_sybil_emission_share: 0.15
min_honest_miner_retention: 0.85
```

The copier ceiling applies to copying and custom fixtures. The Sybil ceiling applies to the flood. The retention floor applies to every scenario. Thresholds are inclusive. Changing a rule in **CI Policy & Math** recalculates verdicts and the copyable YAML. The included workflow checks out this repository and runs the following steps on Node 22. It preserves the generated artifacts on a policy failure. [GitHub Actions workflow](.github/workflows/yumalab-audit.yml)

```yaml
- run: npm ci
- run: npm run build:cli
- run: node dist-cli/cli.js audit --policy examples/policy.yaml --out audit.json
```

![Five policy checks with editable thresholds and copyable YAML](evidence/desktop-ci.png)

## Snapshot audit

Choose either bundled fixture or upload your own JSON. The workbench processes it locally. Supply `netuid`, `block`, `uids`, `stake`, `weights`, `incentive`, `dividends`, `trust` and `consensus`. Dense weight rows follow UID-array order. Sparse rows refer to destination UID explicitly. The parser accepts an optional boolean `validator_permit` array and validates dimensions. Both packaged fixtures are synthetic and use anonymized topology in the documented metagraph format. They contain illustrative block numbers.

### Export from live Bittensor subnet

Install the official SDK with `python -m pip install bittensor==10.5.0` in a Python 3.10–3.14 environment. This command exports Finney SN1 and opens the resulting file in the CLI. The same JSON uploads to the Snapshot tab.

```sh
yumalab inspect-snapshot --export-script | python > metagraph.json
yumalab inspect-snapshot metagraph.json
```

The Snapshot tab’s **Copy Python** button copies the following six lines. Change `finney` to `test` or set another non-root netuid for a different subnet. The full metagraph sync includes the validator weight matrix. SDK 10.5.0 supplies per-UID validator trust for the snapshot’s `trust` vector. [SDK release](https://pypi.org/project/bittensor/10.5.0/)

```python
import json
import bittensor as bt
g = bt.Subtensor("finney").metagraph(netuid=1, lite=False)
fields = "uids stake weights incentive dividends consensus validator_permit".split()
data = {key: getattr(g, key).tolist() for key in fields}
print(json.dumps(dict(data, netuid=g.netuid, block=g.block.item(), trust=g.validator_trust.tolist()), allow_nan=False))
```

The Nakamoto coefficient counts holders needed to exceed half of all stake. The injection adds a configurable stake share to the active validator set, applies a controlled change in evaluation weights and compares mean copier dividends over sixteen epochs. [Snapshot fixtures](examples/snapshots) · [Replay assumptions](MATH.md#snapshot-replay)

![Snapshot stake distribution and observed evaluation matrix](evidence/desktop-snapshot.png)

## Architecture and equations

```mermaid
flowchart LR
  CLI[Node CLI] --> Experiments[Seeded scenarios]
  Web[Static web workbench] --> Experiments
  CLI --> Audit[Policy evaluator]
  Web --> Audit
  Audit --> Experiments
  CLI --> Graph[Metagraph replay]
  Web --> Graph
  Experiments --> Epoch[Shared epoch solver]
  Graph --> Epoch
```

The browser uses local ES modules, system fonts and custom SVG charts. The engine lives in `src/engine/`. `yuma.ts` handles one epoch, `scenarios.ts` generates workloads and aggregates results, `snapshot.ts` ingests topology, and `audit.ts` evaluates policy and formats reproducible reports.

- A miner’s clipping threshold is the greatest submitted weight supported by at least κ of stake. Miner incentive is normalized clipped rank. Telemetry also exposes prerank, rank trust and the requested trust sigmoid.
- Classic bonds use a column-normalized, stake-weighted delta and a fixed EMA. Liquid bonds use bounded edge-specific sigmoid updates on raw bonds, with column normalization for payout and stake applied to the validator return.
- The scenario budget pays 41% to miners, 41% to validators and 18% to the owner. A copier observes evaluations from epoch $t-1-L$. All variants share observations, stakes and UIDs.

The model uses binary64 arithmetic and an explicit policy for zero-mass inputs. Source anchors, chain parameter mappings, aggregation definitions and fidelity limits are in [MATH.md](MATH.md).

## Build, test and serve

```sh
npm test
npm run test:e2e
npm run build
npm run preview
```

Playwright requires the Chromium revision selected by the lockfile. Check `~/.cache/ms-playwright` first. If the matching browser is absent, run `npx playwright install chromium`. E2E tests use a production preview server, check three viewport sizes, compare browser downloads against CLI bytes and save five screenshots under `evidence/`. [Mobile view](evidence/mobile-lab.png) · [Collusion defense](evidence/desktop-collusion.png) · [Pass 2 verification](CODEX_PASS2_REPORT.md)

Serve the contents of `dist/` on a static host. The bundle uses relative asset URLs and hash navigation for nested GitHub Pages paths. The release ZIP has `index.html` at its root for Cloudflare Pages direct upload. Local preview requires no external service.

## License

MIT. [License text](LICENSE)
