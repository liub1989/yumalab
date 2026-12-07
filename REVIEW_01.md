# YumaLab v1.0 — Independent Reviewer Audit (`REVIEW_01.md`)

**Reviewer**: Antigravity (System Architect & Acceptance Gatekeeper)
**Pass Reviewed**: Builder Pass 1 (`86bbe2a`)
**Verdict**: **CHANGES REQUESTED (6 Concrete P0/P1 Findings)**

Pass 1 established a strong mathematical foundation (`src/engine/yuma.ts`), fast reactivity, and a clean Swiss visual system. However, independent CLI execution, scenario analysis, and visual inspection of all 4 screenshots identified **6 concrete system-level defects** that must be fixed before sign-off.

---

## P0 Findings (Must Fix)

### 1. [P0 · Scenario Depth] `Sybil Flood` and `Validator Collusion` Show Identical Attack vs Defended Numbers (`PASS → PASS`)
- **Evidence**: In `CODEX_PASS1_REPORT.md`, `sybil-flood` shows `Attacker capture: 7.44% → 7.44% (PASS → PASS)` and `validator-collusion` shows `Attacker capture: 38.76% → 38.76% (PASS → PASS)`.
- **Why this hurts judges**: If a Bittensor judge selects `Sybil Low-Effort Miner Flood` or `Validator-Miner Collusion Ring`, clicking "Apply Recommended Defense" changes NOTHING on the miner capture or policy verdict!
- **Root Cause**: The "Recommended Defense" is hardcoded to only toggle `Liquid Alpha + lag 3`, whereas the actual Bittensor defense against **minority validator collusion and Sybil sponsorship** is raising **`κ (Kappa)` stake-clipping threshold** (e.g., vulnerable subnet starts at permissive `κ = 0.30` / `0.35` where a 35%–40% sponsor/cartel bypasses clipping and causes **FAIL**, and the scenario's Recommended Defense raises `κ` to `0.55`–`0.60` alongside Liquid Alpha, clipping the cartel weights and turning the verdict from **`FAIL → PASS`**!).
- **Required Fix**:
  1. Give each scenario its own realistic **Vulnerable Baseline Config** vs **Scenario-Specific Recommended Defense Config** (e.g., `weight-copying` defends with `Liquid Alpha + lag 3`; `sybil-flood` starts at permissive `κ = 0.30` where Sybils exceed the 15% cap -> **FAIL**, and hardens to `κ = 0.55` + Liquid Alpha -> **PASS**; `validator-collusion` starts at permissive `κ = 0.35` where the cartel drops honest miner retention below 85% -> **FAIL**, and hardens to `κ = 0.60` -> **PASS**; `stale-validator` shows measurable yield drop for the stale validator under Liquid Alpha + faster bond adaptation!).
  2. Update the left-rail "Recommended Defense" box text dynamically per scenario so judges see *why* that specific hyperparameter change defeats that specific attack (e.g., *"Raise κ from 0.35 → 0.60 to clip minority cartel weights"* vs *"Enable Liquid Alpha + 3-epoch commit-reveal lag"*).

### 2. [P0 · Judge Comprehension & KPI Clarity] Ambiguous KPI Coloring & Missing Stake-Share Context
- **Evidence**: In `evidence/desktop-lab.png`:
  - `Attacker capture: 31.5% → 24.7%` colors `24.7%` bright green without showing that the two copiers hold **`28.0%` of total stake**! Without the stake entitlement baseline, a judge wonders why `24.7%` attacker capture is green.
  - `Honest miner retention: 98.0% → 98.9%` colors `98.0%` bright crimson red even though `98.0%` PASSES the `85%` policy threshold!
- **Required Fix**:
  1. In `Attacker capture` KPI card, show explicit entitlement context in the sublabel: e.g., `vs 28.0% stake share · -6.75 pp with defense` (or `Excess capture: +3.5 pp → -3.3 pp`).
  2. Color KPI numbers semantically based on actual condition (do NOT color a healthy 98% metric bright red if the attack didn't breach the miner retention threshold — use neutral charcoal `#0F172A` for passing attack values and crimson `#DC2626` ONLY when the metric represents an actual failure/regression, keeping green `#059669` for improved/defended values).

### 3. [P0 · Git Author Hygiene] Public Hackathon Repo Uses Unrelated Author Name
- **Evidence**: `git log -1` shows the former experiment identity.
- **Required Fix**: Rewrite local git commit author/committer cleanly to `liub1989 <liub1989@users.noreply.github.com>` and verify zero references to the former identity exist anywhere in the repo or git history.

---

## P1 Findings (High Impact Polish)

### 4. [P1 · CLI Ergonomics] `simulate` and `audit` Silently Pollute Working Directory When `--out` Is Omitted
- **Evidence**: Running `node dist-cli/cli.js simulate --scenario weight-copying --compare-defense` without `--out` silently created `simulation-report.json` and `simulation-report.md` in the repo root, dirtying `git status`.
- **Required Fix**:
  - When `--out <path>` is NOT provided, `simulate` and `audit` MUST print the clean terminal report to stdout ONLY and write **zero files** to disk.
  - When `--out <path>` IS provided, write the JSON (and sibling `.md`) strictly to that requested path.
  - Ensure `yumalab audit --policy examples/policy.yaml --config examples/vulnerable-subnet.yaml` exits with code **`1`** (include an explicit `examples/vulnerable-subnet.yaml` alongside `examples/subnet.yaml` so judges and CI users can test BOTH exit `0` and exit `1` out of the box!).

### 5. [P1 · Real Bittensor Utility] Add Real `btcli` / Bittensor SDK Metagraph Export Bridge in Snapshot Tab & CLI
- **Evidence**: `Metagraph Snapshot Audit` currently accepts local JSON files, which is great, but a real Bittensor subnet owner needs a 1-copy command to export their live Finney/Testnet metagraph into YumaLab's JSON format.
- **Required Fix**:
  - In `Metagraph Snapshot Audit` left rail (collapsible disclosure `Export from live Bittensor subnet`), display a crisp copyable 6-line Python snippet using official `bittensor` SDK (`bt.Subtensor("finney").metagraph(netuid=1)`) that dumps the exact JSON schema `YumaLab` accepts (including `netuid`, `block`, `uids`, `stake`, `weights`).
  - Document the exact same bridge in `README.md` so Track 2 judges immediately see zero-friction adoption on real subnets.

### 6. [P1 · Visual & Table Polish] Desktop Table Row Cut-off & Mobile Chart Left-Edge Tightness
- **Evidence**:
  - In `evidence/desktop-lab.png`, row `#000` in `Per-UID telemetry` is half-clipped above the fixed bottom bar, and there are no quick role filter pills (`All | Validators | Miners | Attackers`) visible at a glance (only a dropdown).
  - In `evidence/mobile-lab.png`, the Y-axis tick `0.75×` sits nearly flush against the left card edge (`~2px` breathing room).
- **Required Fix**:
  - Add clean compact segmented pills (`All` / `Attackers` / `Validators` / `Miners`) on the `Per-UID telemetry` header, tighten vertical spacing slightly on desktop so at least 4 full rows sit cleanly above the bottom bar without half-clipping, and add `+8px` left SVG margin on narrow mobile viewports so Y-axis labels breathe comfortably.
  - Also clean up any untracked files (`simulation-report.*`, `audit-report.*`) created during CLI testing before final commit.

---

## Verification Required for Pass 2 Sign-Off
1. All Vitest unit/fuzz/CLI tests + Playwright E2E tests pass 100%.
2. Re-capture all 4 fresh screenshots (`desktop-lab.png`, `desktop-snapshot.png`, `desktop-ci.png`, `mobile-lab.png`) plus `desktop-collusion.png` (showing `Validator-Miner Collusion Ring` transforming `FAIL → PASS` via `κ` defense!).
3. Repackage `yumalab-web.zip` and verify `gitleaks` 0 leaks + clean git author `liub1989`.
4. Write `CODEX_PASS2_REPORT.md` documenting exact before/after numbers for all 5 scenarios.
