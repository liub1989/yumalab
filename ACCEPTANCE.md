# YumaLab — System-Level Acceptance Specification (v1.0)

> **Role Separation**: This document is the binding system acceptance contract authored by the Architect/Reviewer (Antigravity) BEFORE implementation. The Builder (Codex) must satisfy every gate across all 5 dimensions. Passing unit tests alone is NOT sufficient; the Reviewer will independently execute the CLI, audit the math invariants, stress-test edge cases, and visually inspect every desktop & mobile screenshot before sign-off.

---

## Product Mission & Target Users
**YumaLab** is an open-source, deterministic **Bittensor Yuma Consensus (Yuma2 & Yuma3 Liquid Alpha) Simulator, Adversarial Stress-Testing CLI, and Interactive Incentive Lab** built for **2026 Bittensor Global Hackathon — Track 2 (Developer Tools & Infrastructure)**.

Two real users must succeed within 60 seconds:
1. **Bittensor Subnet Engineer / Owner**: Needs to verify whether a subnet's hyperparameter config (`kappa`, `bonds_moving_avg`, `liquid_alpha_enabled`, `alpha_low`, `alpha_high`, `alpha_sigmoid_steepness`, `commit_reveal_weights_interval`, `tempo`) resists **weight-copying validators, Sybil low-quality miner floods, validator cartels, and stale/lazy validators** BEFORE paying TAO to deploy onchain, and gate regressions in CI (`yumalab audit`).
2. **Hackathon Judge (60-Second Evaluation)**: Opens the live interactive Web Workbench (`yumalab.adairs.top` / GitHub Pages) or runs `npx yumalab` / `yumalab` CLI — must immediately grasp the real Bittensor problem, click a 1-click adversarial scenario, compare **Honest Baseline vs Attack (Classic Yuma2) vs Defended (Yuma3 Liquid Alpha + Commit-Reveal)** side-by-side, inspect per-UID emissions/bonds/dividends, and export a reproducible JSON/Markdown audit report.

---

## Dimension 1 — Mathematical & Protocol Fidelity (Subtensor Parity)
The simulation engine (`packages/core` or `src/engine`, shared identically between the CLI and the Web Workbench — ZERO duplicated math!) MUST implement exact deterministic Bittensor Yuma Consensus mechanics:

1. **Exact Input Schema**:
   - Validators ($i \in \{0..M-1\}$) with stake $S_i$ (normalized $\hat{S}_i = S_i / \sum S$), weight matrix $W_{ij}^{(t)}$ (row-normalized per epoch), optional `commit_reveal_lag` ($L \ge 0$ epochs where weight-copiers only observe weights from epoch $t - 1 - L$).
   - Miners ($j \in \{0..N-1\}$) with true ground-truth quality score $q_j^{(t)} \in [0, 1]$ (including dynamic quality shocks / new high-quality miner entry so bond lag and weight-copying advantage are realistically observable!).
2. **Exact Yuma2 & Yuma3 (Liquid Alpha) Equations**:
   - **Stake-weighted consensus threshold clipping**: For each miner $j$, compute stake-weighted $\kappa$-quantile consensus weight $C_j = \text{weighted\_quantile}(\hat{S}, W_{\cdot j}, \kappa)$ (default $\kappa = 0.5$, matching Subtensor's `weighted_median_col` / $\kappa$-clipping).
   - **Clipped weights**: $\bar{W}_{ij} = \min(W_{ij}, C_j)$.
   - **Miner Rank, Trust, Consensus & Incentive**:
     - Preranks $P_j = \sum_i \hat{S}_i W_{ij}$, Ranks $R_j = \sum_i \hat{S}_i \bar{W}_{ij}$.
     - Miner Trust $T_j = R_j / P_j$ (when $P_j > 0$, else $0$), Consensus $\bar{C}_j = \sigma(\rho (T_j - \kappa))$ with $\rho = 10$ (Subtensor default).
     - Normalized Miner Incentive $I_j = \text{normalize}(R_j \cdot \bar{C}_j)$ (or exact Subtensor rank-weighted incentive; clearly documented in formula panel & `MATH.md`!).
   - **Validator Bonds — Classic Yuma2 vs Yuma3 Liquid Alpha**:
     - Instantaneous bond $\Delta B_{ij} = \text{normalize}_j(\hat{S}_i \cdot \bar{W}_{ij})$ (or row/col-normalized clipped bond share per Subtensor `compute_bonds`).
     - **Classic Yuma2**: fixed $\alpha = 1 - \text{bonds\_moving\_avg} / 10^6$ (Subtensor default `bonds_moving_avg = 900_000` -> EMA decay $0.9$ on prior bonds, $0.1$ on new bonds: $B^{(t)} = (1 - \alpha) B^{(t-1)} + \alpha \Delta B^{(t)}$).
     - **Yuma3 Liquid Alpha (`liquid_alpha_enabled = true`)**: dynamic $\alpha_{ij} \in [\alpha_{\text{low}}, \alpha_{\text{high}}]$ computed via logistic sigmoid of consensus-weight alignment scaled by `alpha_sigmoid_steepness` (with `alpha_low` default `0.7`, `alpha_high` default `0.9`, steepness default `1000` scaled appropriately so high-consensus validators adapt fast while divergent/copying validators adapt at different rate, strictly bounded in $[\alpha_{\text{low}}, \alpha_{\text{high}}]$!).
     - **Explicit Yuma3 Bond Reset / Normalization**: Column-normalize bond matrix $B_{\cdot j}$ per miner so dividends distribute cleanly without floating-point drift.
   - **Validator Dividends & Real Bittensor 41/41/18 Emission Split**:
     - Validator Dividends $D_i = \text{normalize}(\sum_j B_{ij} I_j)$.
     - Epoch Emissions (in TAO/epoch): Miner pool `41%` ($\times I_j$), Validator pool `41%` ($\times D_i$), Subnet Owner take `18%`.
   - **Mathematical Invariants (MUST be enforced by property/fuzz tests!)**:
     - Conservation of emissions: $\sum E_{\text{miner}} + \sum E_{\text{val}} + E_{\text{owner}} = E_{\text{epoch}}$ within $10^{-9}$ for EVERY epoch and EVERY scenario.
     - Non-negativity: All $W, C, R, I, B, D, E \ge 0$, zero `NaN` / `Infinity` even with 0-stake validators, all-zero weights, single-miner edge case, or extreme `kappa` (`0.05`..`0.95`).
     - Determinism: Identical seed + config produces byte-identical JSON output across repeated CLI & browser runs.
     - Security Metric Computations:
       - **Adversarial Capture Ratio** (share of validator dividends or miner incentives captured by attacker UIDs vs their honest stake/quality share)
       - **Weight-Copier Free-Ride Advantage** (copier dividend-per-TAO / honest-validator dividend-per-TAO — must measurably DROP when switching from Classic Yuma2 with `commit_reveal_lag = 0` to Yuma3 Liquid Alpha + `commit_reveal_lag >= 1`!)
       - **Honest Miner Regret / Emission Loss (%)**
       - **Gini Coefficient & Nakamoto Coefficient** of emission distribution.

---

## Dimension 2 — Real Developer CLI, Testing Harness & CI Workflow
1. **Installable CLI (`yumalab`)** runnable with zero external paid APIs:
   - `yumalab scenarios` — lists built-in Bittensor adversarial scenarios with concise descriptions.
   - `yumalab simulate --scenario <name> [--config subnet.yaml] [--compare-defense] [--out report.json]` — runs deterministic multi-epoch simulation (e.g. 60 epochs), prints crisp terminal summary table (Baseline vs Attack vs Defended deltas), and writes structured JSON + Markdown audit report.
   - `yumalab audit --policy <policy.yaml>` — runs a full suite of adversarial stress tests against a subnet's hyperparameter file and evaluates concrete pass/fail security assertions (e.g., `max_copier_advantage <= 1.05`, `max_sybil_emission_share <= 0.15`, `min_honest_miner_retention >= 0.85`). Returns exit code **`0`** on PASS and **`1`** on FAIL so Subnet Owners can drop it directly into **GitHub Actions CI**! (Include a working `.github/workflows/yumalab-audit.yml` example in repo!)
   - `yumalab init` — scaffolds a starter `subnet.yaml` + `policy.yaml` in a target directory.
   - `yumalab inspect-snapshot <file.json>` — ingests a Bittensor metagraph JSON snapshot (matching `btcli` / Taostats metagraph schema: `netuid`, `block`, `uids`, `stake`, `weights`, `incentive`, `dividends`, `trust`, `consensus`; include 2 realistic anonymized subnet snapshots in `examples/snapshots/`, e.g., Subnet-1 Text Prompting style & Subnet-19 Vision style!) and runs a live vulnerability audit on that real-format metagraph!
2. **Zero Duplication**: Web Workbench imports the EXACT same TypeScript simulation engine & scenario definitions as the CLI.

---

## Dimension 3 — Visual Craft & Anti-"AI/Codex Slop" Design System
> **HARD ANTI-SLOP BAN**: The Reviewer WILL REJECT the UI if it looks like generic AI/Codex output!
> Explicitly FORBIDDEN:
> - Dark neon purple/cyan cyberpunk gradients or glowing glassmorphism cards
> - Rainbow pie charts or overlapping illegible chart labels
> - Walls of identical 3-column marketing fluff cards above the fold
> - Tiny `<12px` body text or clipped numbers or horizontal scrollbars on desktop (`1440×900`) or mobile (`390×844`)

Required **Swiss Precision Protocol-Lab Design System**:
1. **Palette & Typography**:
   - Crisp clinical light instrument background (`#F8FAFC`), pure white elevated cards (`#FFFFFF`) with 1px precision hairline borders (`#E2E8F0`), deep charcoal ink (`#0F172A`), muted slate secondary text (`#475569`).
   - Disciplined semantic accents ONLY:
     - Primary Brand / Honest Baseline: Deep Cobalt (`#1D4ED8`)
     - Attack / Vulnerability Alert: Crimson (`#DC2626` on `#FEF2F2`)
     - Defended / Pass: Emerald (`#059669` on `#ECFDF5`)
     - Caution / Drift: Amber (`#D97706` on `#FFFBEB`)
   - All numeric values, TAO amounts, percentages, and UIDs MUST use `font-variant-numeric: tabular-nums` and crisp monospace alignment.
2. **Layout & Visual Hierarchy (1440×900 First Screen)**:
   - Compact 56px top bar: crisp geometric `YumaLab` logo mark + brand title + `Yuma2 / Yuma3 Liquid Alpha` engine badge + clean top tabs: **`Adversarial Lab`** | **`Metagraph Snapshot Audit`** | **`CI Policy & Math`** + GitHub link (`https://github.com/liub1989/yumalab`).
   - **Above the Fold on `Adversarial Lab`**:
     - Left Rail (~320px): Scenario selector (5 rich presets: `Weight-Copying Cartel`, `Sybil Low-Effort Miner Flood`, `Validator-Miner Collusion Ring`, `Stale/Lazy Validator Drift`, `Custom Parameter Lab`) + Hyperparameter controls (`kappa`, `bonds_moving_avg`, `Liquid Alpha toggle`, `alpha_low`, `alpha_high`, `commit_reveal_lag`, `epochs`) + **1-Click "Apply Recommended Defense"** toggle button!
     - Main Canvas (right ~1040px):
       1. **Verdict Strip** (4 crisp KPI metric cards showing **Attack vs Defended** side-by-side deltas: e.g., `Copier Advantage: 1.24x → 0.96x`, `Honest Miner Retention: 71.2% → 96.4%`, `Attacker Capture: 28.8% → 3.6%`, `CI Audit Status: FAIL → PASS`).
       2. **Primary Visual Chart (Clean Custom SVG, ZERO broken third-party chart clipping)**: Multi-epoch Time-Series Chart comparing **Attack (Classic Yuma2)** vs **Defended (Yuma3 + Commit-Reveal)** trajectories with clear axes, hover inspection tooltip, gridlines, and non-overlapping legend!
       3. **Per-UID Telemetry Table**: Sortable/filterable table of all Validators & Miners showing `UID`, `Role (Honest / Copier / Colluder / Sybil)`, `Stake (τ)`, `Trust`, `Consensus`, `Bond Share`, `Incentive / Dividend`, `Epoch Emission (τ)`, and `Attack vs Defended Δ`!
       4. **Export Controls**: `Download Audit JSON`, `Download Markdown CI Report`, `Copy CLI Command` (generates exact reproducible `yumalab simulate ...` command matching current UI sliders!).
   - **`Metagraph Snapshot Audit` Tab**:
     - Load bundled realistic Bittensor subnet snapshots (`SN1-style` & `SN19-style`) OR drop any custom metagraph JSON file, inspect stake concentration (Nakamoto/Gini), simulate an instant weight-copier injection against that real metagraph topology, and get a concrete hyperparameter hardening recommendation!
   - **`CI Policy & Math` Tab**:
     - Interactive Policy Threshold Builder (live PASS/FAIL preview against all 4 attack scenarios simultaneously!) + copyable `policy.yaml` & GitHub Actions workflow + clear mathematical reference of Yuma2 vs Yuma3 Liquid Alpha equations.

---

## Dimension 4 — Judge 60-Second Flow & Usability
1. **Zero Dead State**: App boots immediately with `Weight-Copying Cartel` already simulated (60 epochs) showing an unmistakable **FAIL (Attack)** vs **PASS (Defended)** visual story on frame 1 — ZERO empty loading screens!
2. **Instant Reactivity**: Moving any slider or toggling `Liquid Alpha` / `Commit-Reveal Lag` re-runs the 60-epoch simulation in **< 50ms** with smooth live chart & KPI updates.
3. **Self-Documenting Tooltips**: Hovering `?` beside `κ (Kappa)`, `Liquid Alpha`, `Bond EMA`, `Commit-Reveal Lag`, or `Copier Advantage` displays a crisp 1-sentence plain-English explanation of what it means in Bittensor.
4. **Zero Console Errors & Responsive Mobile (`390×844`)**: Verified via Playwright across `1440×900`, `1280×800`, and `390×844` with `scrollWidth <= innerWidth` (0 horizontal overflow).

---

## Dimension 5 — Release, Security & Hackathon Submission Completeness
1. **Clean Open-Source MIT Repository** (to be pushed to public `https://github.com/liub1989/yumalab` once reviewed and approved):
   - Zero secrets, zero private keys, zero hardcoded tokens (`gitleaks` 0 leaks!).
   - Comprehensive `README.md` (problem, architecture diagram, quickstart CLI + Web, exact Yuma2/Yuma3 math summary, CI integration snippet, screenshots).
   - `MATH.md` documenting exact equations and Subtensor parity choices.
   - `PITCH.md` concise judge pitch summary ready for HackQuest submission form.
2. **Automated Verification Gates**:
   - Unit + Mathematical Invariant + Fuzz tests (≥ 35 tests, 100% PASS).
   - CLI End-to-End integration tests (all 5 subcommands including exit code `0` vs `1` on `yumalab audit`).
   - Playwright Web E2E tests verifying all 3 tabs, slider reactivity, preset switching, snapshot upload, JSON/Markdown export download, mobile 390px zero-overflow, and capturing full evidence screenshots (`desktop-lab.png`, `desktop-snapshot.png`, `desktop-ci.png`, `mobile-lab.png`).
3. **Final Polish & Review Loop**:
   - Builder outputs Pass 1 -> Reviewer (Antigravity) runs independent audit + visual screenshot review -> writes `REVIEW_01.md` -> Builder fixes EVERY P0/P1 finding -> Reviewer re-verifies -> ONLY THEN do we record the `< 2 min` English HD demo video and prepare HackQuest submission!
