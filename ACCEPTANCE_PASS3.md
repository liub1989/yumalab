# YumaLab — Pass 3 Championship Acceptance Specification (`ACCEPTANCE_PASS3.md`)

> **Why Pass 3 Exists**: Pass 2 achieved a clean, solid `7.5 / 10` submission. To legitimately compete for **1st / 2nd Place ($1,500 / $1,000 USDC)** in **2026 Bittensor Global Hackathon — Track 2 (Developer Tools & Infrastructure)** evaluated by Opentensor Foundation core engineers, YumaLab must cross the line from "clean hackathon simulator" to "indispensable subnet engineering instrument". Every gate below is mandatory; the Reviewer will audit and reject Pass 3 if ANY single gate is weak or superficial.

---

## Gate 1 — Interactive 2D Hyperparameter Safety Frontier (`κ × Commit-Reveal Lag` Heatmap)
A real Bittensor subnet operator does not tune one slider blindly in isolation; they need to see the **safe vs vulnerable parameter region** across two interacting consensus levers simultaneously.
- **Core Engine (`src/engine/frontier.ts`)**:
  - Deterministic 2D grid sweep over `κ ∈ [0.30, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65]` (8 rows) × `commit_reveal_lag ∈ [0, 1, 2, 3, 4, 5]` (6 cols) = **48 cells**, computed for the active scenario (or worst-case across all scenarios!) under current `Liquid Alpha` setting.
  - Each cell computes exact `(policyPass, worstCopierAdvantage, attackerCapture, honestMinerRetention)` and identifies the **Pareto-optimal minimal-friction safe point** (lowest lag + moderate `κ` that still passes all policy checks!).
  - Performance gate: full 48-cell 2D sweep MUST compute in **`< 180ms`** in browser (use clean epoch horizon e.g. 30–40 epochs or optimized typed arrays so switching Liquid Alpha ON/OFF redraws the entire 48-cell safety map smoothly!).
- **Web UI (`Safety Frontier` card/sub-view in `Adversarial Lab` or dedicated 4th tab `Safety Frontier`)**:
  - Clean, Swiss-precision interactive 8×6 grid heatmap (Emerald `#059669` safe cells, Crimson `#DC2626` vulnerable cells, bold highlight ring on the **Currently Selected `(κ, lag)`** and a star/outline badge on the **Recommended Optimal Cell**).
  - Hovering any cell displays exact tooltip (`κ = 0.55, Lag = 3 ep · Copier 0.86× · Retention 98.9% · PASS`).
  - **Clicking any cell** immediately applies that `(κ, lag)` into the live lab and switches/updates the curves!
  - Include a 1-click **`Compare Liquid Alpha ON vs OFF`** toggle right on the Safety Frontier so judges watch the green safe region visibly expand!
- **CLI Subcommand (`yumalab sweep`)**:
  - `yumalab sweep --scenario <name> [--policy policy.yaml] [--out frontier.json]` prints a crisp ASCII/Unicode PASS/FAIL matrix directly in the terminal and recommends the optimal `(κ, lag)` pair!

---

## Gate 2 — Real Captured Bittensor Finney Mainnet Anonymized Metagraphs
- **HARD REQUIREMENT**: Stop relying solely on synthetic 24-UID mock snapshots!
- Fetch **2 real, anonymized Bittensor Finney Mainnet subnet snapshots** (e.g., **Real Finney SN1** and **Real Finney SN19** or another active top subnet, 256 UIDs each, real stake distribution, real sparse weight matrix, real block height, hotkeys stripped/anonymized to `UID #000..#255` with explicit provenance metadata: `source: "finney-mainnet-anonymized"`, `block`, `captured_at`, `netuid`).
- Bundle them cleanly (compact JSON, `< 150 KB` each by storing sparse weight rows or top active links cleanly!) alongside the existing fast synthetic fixtures so `Metagraph Snapshot Audit` opens directly onto **REAL Bittensor Finney Mainnet Topology**!
- Verify `Metagraph Snapshot Audit` renders cleanly on **256-UID real snapshots** (top-16 validators × top-16 miners legible heatmap with clear `"Showing top 16 of 256 UIDs by stake/weight"` caption, zero DOM lag `< 100ms`, zero horizontal overflow!).

---

## Gate 3 — `opentensor/subtensor` Rust Reference Parity Suite
- Create `tests/subtensor-parity.test.ts` testing concrete reference vectors matching `opentensor/subtensor` (`pallets/subtensor/src/epoch/run_epoch.rs`):
  1. `u16::MAX` (65535) integer weight normalization parity (round-trip u16 weight rows match normalized float weights within `< 1e-4`).
  2. Exact `κ = 0.5` weighted-median tie boundary (stake `[0.5, 0.5]` with weights `[0.8, 0.2]` resolves to exact Subtensor tie behavior).
  3. Zero-weight / single-validator / dormant-miner edge cases produce exact Subtensor non-NaN zero-dividend/fallback invariants.
  4. Liquid Alpha monotonicity & clamping: `alpha_low <= alpha_ij <= alpha_high` holds strictly across 1,000 randomized weight/bond/consensus triples; steeper `alpha_sigmoid_steepness` strictly sharpens transition around threshold.
  5. Document exact parity scope and intentional abstractions transparently in `MATH.md` (zero hand-waving or fake claims).

---

## Gate 4 — Strict Anti-Slop Visual & UX Polish Audit
- Re-capture and visually inspect ALL desktop (`1440×900`) and mobile (`390×844`) screenshots including the new **`evidence/desktop-frontier.png`** (2D Safety Frontier Heatmap) and updated **`evidence/desktop-snapshot.png`** (showing real 256-UID Finney Mainnet SN1!).
- Zero clipped text, zero overlapping axis labels, zero console errors, zero third-party network calls, `< 60 KB` core static app bundle (excluding compressed mainnet JSON fixtures).

---

## Gate 5 — Studio-Grade English Voiced Hackathon Walkthrough Video (`<= 75s`)
- Follow `VIDEO_ACCEPTANCE.md` strictly!
- **0–4s Hook Card**: Crisp title card showing the concrete Bittensor pain (`"Testing Subnet Incentives on Mainnet Costs TAO. YumaLab Tests Them Before You Deploy."`) — NEVER freeze on a static screen for > 3s!
- **Studio English Voiceover** via MiMo TTS (`voice: "Chloe"` or natural technical engineer voice via `voicedesign`), paced at brisk, confident English engineer cadence (`60–70s` total!), walking seamlessly through:
  1. `Adversarial Lab` (`Weight-Copying FAIL → PASS` + `Sybil κ Clipping FAIL → PASS`)
  2. `2D Safety Frontier Heatmap` (`κ × Lag` live grid + clicking optimal cell + Liquid Alpha ON/OFF expansion!)
  3. `Real 256-UID Finney Mainnet Snapshot Audit` (Nakamoto, Gini, Weight Matrix, live Copier Injection)
  4. `CI Policy & CLI Sweep` (`yumalab audit` exit 0/1 in GitHub Actions)
- Visually inspect `t=0.05s`, mid-frames, and end-card + verify exact audio/video sync before final HackQuest submission!
