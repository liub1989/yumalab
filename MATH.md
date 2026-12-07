# YumaLab v1.0 · Model and verification

## Scope and reference

YumaLab is a deterministic, floating-point epoch model. Its reference is Subtensor commit `3efc1d78cd9f64f8e27a40cada82669295782f5f`. The sparse epoch path uses majority-supported clipping, normalized rank for miner incentive, and different stake placement in classic and liquid dividend calculations. The workbench exposes the contract’s trust sigmoid as a diagnostic. Chain-matching fixed-point rounding, storage quantization, active-set selection, registration fees, multiple mechanisms, dynamic TAO exchange rates and block execution are outside this model. [Epoch implementation](https://github.com/opentensor/subtensor/blob/3efc1d78cd9f64f8e27a40cada82669295782f5f/pallets/subtensor/src/epoch/run_epoch.rs#L1004) · [Weighted median](https://github.com/opentensor/subtensor/blob/3efc1d78cd9f64f8e27a40cada82669295782f5f/pallets/subtensor/src/epoch/math.rs#L962)

## Parameters

| File key | Lab default | Chain interpretation or simulator unit |
| --- | ---: | --- |
| `kappa` | 0.50 | Majority support, expressed as a fraction. Convert a stored u16 proportion by dividing by 65,535. |
| `bonds_moving_avg` | 900000 | `BondsMovingAverage`, prior-bond persistence in millionths. |
| `liquid_alpha_enabled` | true | Selects the Yuma3 + Liquid Alpha path. False selects classic Yuma2. The chain can configure Yuma3 and Liquid Alpha independently. |
| `alpha_low`, `alpha_high` | 0.70, 0.90 | Update bounds in unit fractions. Convert raw u16 endpoints by dividing by 65,535. |
| `alpha_sigmoid_steepness` | 1000 | Runtime steepness units, divided by 100 in the exponent. |
| `commit_reveal_lag` | 3 | Additional epochs of withheld evaluations. The config reader accepts `commit_reveal_weights_interval` as an epoch-unit alias. |
| `tempo` | 360 | Blocks per nominal epoch, recorded as run metadata. The solver steps in complete epochs. |
| `epochs`, `seed`, `epoch_emission` | 60, 52, 100 | Simulator horizon, unsigned 32-bit random seed, and τ budget per epoch. |

The delay abstracts chain reveal scheduling into an observation rule. Resolve block-based inputs to epoch units before importing. The emission split is the 41/41/18 accounting convention specified for this lab. On-chain owner take, token denomination and actual available rewards depend on chain state. The scenario presets below supply their own κ, update bounds and reveal interval.

## One epoch

Let $i$ index validators and $j$ index miners. Inputs are a nonempty, finite, nonnegative stake vector, a rectangular weight matrix, optional prior bond state and miner column indices to reset. The scenario layer also supplies a truth vector $q(t)\in[0,1]^N$ to generate evaluations. Quality is unavailable to the epoch solver. Write $\operatorname{norm}(x)=x/\sum x$ for positive mass and $\operatorname{col}(A)$ for independent column normalization. Empty-mass rows and columns in intermediate matrices remain zero.

1. **Normalize.** $s=\operatorname{norm}(S)$ and $w_i=\operatorname{norm}(W_i)$.
2. **Clip.** $C_j$ is the greatest submitted weight $c$ supported by at least $\kappa$ of the positive stake, $\sum_{i:w_{ij}\ge c}S_i\ge\kappa\sum_iS_i$. Sort weights descending, accumulate stake and take the first crossing, including equality. Zero total stake yields zero thresholds. For equal stakes submitting 0.2 and 0.8 with $\kappa=0.5$, the boundary value is 0.8. Define $u_{ij}=\min(w_{ij},C_j)$.
3. **Rank and diagnose.** $P_j=\sum_i s_iw_{ij}$, $R_j=\sum_i s_iu_{ij}$, $T_j=R_j/P_j$ with zero for a zero denominator. Report $H_j=\sigma(10(T_j-\kappa))$ and validator trust $\sum_j u_{ij}$. The JSON fields `threshold` and `consensus` hold $C$ and $H$ respectively. The chain’s consensus weight corresponds to `threshold`.
4. **Allocate miner incentive.** $I=\operatorname{norm}(R)$, following the referenced sparse epoch.
5. **Reset.** Clear prior entries on every newly registered miner column. In the scenario suite onboarding occurs at displayed epoch 15. For a cold start all prior bonds are zero.

### Classic Yuma2

$$
\Delta B=\operatorname{col}(s_i u_{ij}),\quad
a=1-\text{bonds_moving_avg}/10^6,\quad
B_t=\operatorname{col}((1-a)B_{t-1}+a\Delta B).
$$

The contract defaults place 0.9 of the previous bond and 0.1 of the new bond into the EMA. $D=\operatorname{norm}(B_t I)$. The carry state is column-normalized and uses full-precision values. [Classic bonds](https://github.com/opentensor/subtensor/blob/3efc1d78cd9f64f8e27a40cada82669295782f5f/pallets/subtensor/src/epoch/run_epoch.rs#L1100)

### Yuma3 Liquid Alpha

Use full clipping penalty and current-epoch consensus. Let $b$ be the previous **raw** bond and $u$ the weight used for bonds. The pinned sigmoid computes a buy or sell gap for each edge.

$$
d=\begin{cases}\max(0,u-C_j)&u\ge b\\ b-u&u<b\end{cases},\qquad
a=\operatorname{clamp}_{[l,h]}\left(l+(h-l)\sigma\left(\tfrac{k}{100}(d-0.5)\right)\right).
$$

$$
B^{raw}_{ij,t}=(1-a)b+au,\quad B_t=\operatorname{col}(B^{raw}_t),\quad
D=\operatorname{norm}\big(s\odot (B_t I)\big).
$$

With full clipping, a buy gap is zero and a sell gap can be positive. Stake enters after column normalization on the liquid path. Keeping a raw state for the next epoch avoids feeding relative ownership back as a weight. Inspect `last.state`, `last.bonds`, `last.alpha` and `last.delta` in an exported simulation. The lab applies the bounded liquid rule in degenerate epochs as well. The runtime can fall back to fixed alpha for an empty consensus vector. [Liquid bond update](https://github.com/opentensor/subtensor/blob/3efc1d78cd9f64f8e27a40cada82669295782f5f/pallets/subtensor/src/epoch/run_epoch.rs#L1545) · [Alpha sigmoid](https://github.com/opentensor/subtensor/blob/3efc1d78cd9f64f8e27a40cada82669295782f5f/pallets/subtensor/src/epoch/run_epoch.rs#L1781)

### Payout and zero-mass cases

For budget $E$, pay $0.41 E I_j$ to each miner, $0.41 E D_i$ to each validator and $0.18 E$ to the owner. An all-zero rank vector splits the miner pool uniformly. With zero dividend mass, allocate by stake, or uniformly across validators if all stakes are zero. These explicit laboratory fallbacks preserve both pools during adversarial edge cases. Zero emission produces zero transfers. All-zero columns carry zero normalized bond mass.

## Experiment design

Every variant shares IDs, stakes, quality paths, seed and benchmark draws. Six validators share 100 τ. The copying, stale and mixed fixtures allocate 24, 19, 16, 13, 16 and 12 τ by UID. Sybil and collusion stakes are listed below. Most fixtures have seven miner slots including an entrant. The Sybil fixture has six incumbents and four low-quality entrants. The baseline evaluates every UID honestly, including the UIDs subsequently assigned adversarial roles. Both the all-honest reference and the attack use classic bonds (0.10 update rate), zero extra lag and the scenario’s vulnerable κ. The candidate uses the recommended settings below or the supplied subnet configuration. Changing the candidate leaves the two reference trajectories fixed at the same seed, horizon and budget. Retention therefore includes the payout effects of changing κ as well as changing submitted weights.

| Scenario | Vulnerable κ | Recommended κ | Liquid update bounds | Extra reveal lag |
| --- | ---: | ---: | --- | ---: |
| Weight copying | 0.50 | 0.50 | 0.70–0.90 | 3 |
| Sybil flood | 0.30 | 0.55 | 0.70–0.90 | 0 |
| Validator collusion | 0.35 | 0.60 | 0.70–0.90 | 0 |
| Stale validator | 0.50 | 0.50 | 0.85–0.95 | 0 |
| Custom lab | 0.40 | 0.55 | 0.70–0.90 | 3 |

A rotating workload yields $q_j(t)=f_j+0.65[(1+\cos(0.42t+\phi_j))/2]^2$. Incumbents have floor 0.05, the arriving high-capacity miner has floor 0.30 and zero pre-registration quality. Sybil entrants use a separate low floor of 0.035 with amplitude 0.01. Honest validators multiply quality by $f+U^2$ and normalize their scores. The Sybil and collusion fixtures use $f=0.50$ to model evaluators running similar benchmarks. The copying, stale and mixed workloads use $f=0.015$ for noisier independent evaluations. A seeded 32-bit linear congruential generator supplies phases and evaluations. Four pre-window epochs provide public history without preloading bonds.

- **Weight copying.** Two validators aggregate public independent evaluators’ normalized rows by arithmetic mean. A copier at epoch $t$ observes that aggregate from $t-1-L$ and submits zero if the requested history predates the fixture.
- **Sybil flood.** Stakes are [18, 14, 12, 10, 11, 35] τ. The 35 τ sponsor favors the four entrants after epoch 14. Its stake alone clears κ = 0.30. At κ = 0.55, the clipping threshold needs support from independent validators. Their quality remains low.
- **Collusion.** Stakes are [20, 17, 13, 12, 21, 17] τ. The last two validators hold 38% combined and promote two affiliated miners in alternating six-epoch campaigns beginning at epoch 15. A campaign gives affiliated targets a raw score of 0.9 and scales outside scores by 0.1.
- **Stale validator.** A 16 τ validator evaluates once per twelve epochs and reuses its own row between evaluations.
- **Custom lab.** A 16 τ copier and 12 τ sponsor coexist. Sliders and CLI overrides change the candidate configuration while preserving the workload.

Seed 52 is an illustrative copying fixture chosen to expose the difference between the bond regimes and the reveal delay. Other seeds, workloads, horizons and stake distributions can reverse an improvement.

## Reading the metrics

| Field | Definition and aggregation |
| --- | --- |
| `advantage` | Per epoch, copier dividend share / copier stake share, divided by honest dividend share / honest stake share. Use stale UIDs for the stale fixture. Arithmetic mean of defined epoch ratios. Null for fixtures with no such cohort. |
| `capture` | Mean adversarial share of the miner pool for scenarios with adversarial miners. Otherwise mean adversarial validator dividend share. |
| `captureEntitlement` | Validator stake share for validator capture, or mean share of total ground-truth quality for miner capture, including pre-entry epochs. |
| `captureRatio` | Arithmetic mean of the per-epoch capture / entitlement ratios. Skip epochs with zero entitlement and return null when none are defined. |
| `retention`, `regret` | Let $X_j$ and $Y_j$ be cumulative run and baseline incentives for UID $j$. Retention is $\sum_{j\in H}\min(X_j,Y_j)/\sum_{j\in H}Y_j$ over honest miners. Regret is one minus retention. Surplus on one miner cannot cancel loss on another. Series samples apply the same calculation to a single epoch. |
| `honestValidatorShare` | Mean fraction of the validator pool retained by honest validators. |
| `sybilShare` | Mean miner incentive of registered Sybil indices, counting zero pre-entry payouts. |
| `gini` | Sort participant payouts increasing. $G=\sum_i(2i-n-1)x_i/(n\sum_i x_i)$ for one-based indices. Report the epoch mean, excluding the owner. Zero total yields zero. |
| `nakamoto` | Fewest participant UIDs whose descending payouts exceed half the total. The headline uses the final epoch. Zero total yields zero. |

The chart’s trailing five-epoch mean is a display option. Policy evaluates the full-run metrics. A maximum or minimum in a policy key sets an inclusive bound on the aggregated metric. A scenario passes when every applicable rule passes. The suite passes when every scenario passes. The classic and defended variants share rank equations, so changing only the EMA cannot affect miner incentive with identical weights.

## Snapshot replay

The parser accepts one row per UID with dense weights in UID-array order, sparse `[destination_uid, weight]` pairs, or an empty row. Numeric strings are accepted. Unknown destinations, duplicate UIDs, malformed rows and nonfinite or negative numbers produce input errors. Supported files contain 1–1,024 UIDs. Embedded `incentive`, `dividends`, `trust` and `consensus` are preserved as supplied. A validator permit vector, if present, governs inclusion in the replay. Otherwise positive outgoing weight and positive stake identify an evaluator.

Stake statistics include all UIDs. For a requested final copier fraction $p$, add synthetic stake $p\sum S_{active}/(1-p)$. Replay sixteen epochs on the observed edges. At epoch seven add 0.8 to the least-supported target in each normalized evaluation row and renormalize. The copier follows the stake-weighted aggregate at its permitted observation age. Missing prehistory uses the observed block. The report compares mean dividends and names the shocked UID. This single-block sensitivity experiment assumes a workload shock. It cannot identify actual copying or reconstruct historical emissions.

## Verification

The test suite checks stake-support ties, asymmetric κ, raw liquid carry, reset columns, a hand-computed classic EMA, strict-majority concentration, pathological zero inputs and 600 seeded networks. It checks both pools and total emission to absolute error below $10^{-9}$ at each epoch of every shipped scenario and variant. Seeded cosine and sigmoid use a common range-reduced series implementation because JavaScript engines may approximate transcendental functions differently. Variation across native functions is tested within floating-point tolerances. Playwright compares downloaded files byte-for-byte against a fresh Node CLI execution.
