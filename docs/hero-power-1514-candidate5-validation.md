# Hero Power candidate 5 — verification (not deployed)

## Why this candidate differs

Original flat-conversion drafts erased part of the earned value of secondary ratings such as enemy Armor/Magic Resist penetration, Haste, control resistance, Defense and shield strength. That changed fight matchups even when proposed core defensive bonuses were reduced. Candidate 5 restores those earned rating amounts, tones down the new core defensive bonuses, routes offence to the existing damage profile, and leaves the current Glyph, Talent, Prayer, Hero Level, Star and Skill systems intact. The Journal adds a flat account-wide 5,000 at complete tracked progression, outside Prayer and decision gates.

## Test scope

Candidate 5 passes the dedicated client/server card, item, cost, localization and Journal parity checks (13 checks). Baseline is exact v1513 at 4523df66d. Sim outcomes are paired on matching seeds. The candidate’s exact commit 480f755a9 passed the six-job CPU-only cluster selection on PC2, including campaign, Vault and arena. Server hash matched the candidate. The registered raid and Forge selection also passed on the same game code at 1cecf711a: 37 Forge checks, 11 raid save/retry checks and 18 raid combat checks. Both selections were CPU-only on PC2. The all-Mythical audit is a separate fixture and does not include a future Mythical bonus.

## Power by progression stage

Exact Shapley shares use all 512 combinations and exclude the unallocated base card. The targets at Max are 21/21/14/14/8/7/6/5/4 in table order. Temper marginal includes its induced Resonance. Percentages are guides, not reasons to cut an existing curve.

| Hero | Cmd | Total | Glyphs % | Talents % | Prayer % | Equipment % | Level % | Stars % | Skills % | Academy % | Journal % | Temper marginal |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Konwu | 30 | 14,978 → 15,466 | 27.6→26.6 | 38.4→37.1 | 0.0→0.0 | 1.8→3.3 | 12.0→11.8 | 2.6→2.5 | 17.3→16.7 | 0.2→0.2 | 0.0→1.8 | 29 → 266 |
| Konwu | 50 | 28,378 → 29,844 | 27.3→25.8 | 39.7→37.6 | 1.2→1.2 | 3.2→5.3 | 10.1→9.7 | 2.8→2.6 | 14.6→13.9 | 1.1→1.1 | 0.0→2.7 | 218 → 901 |
| Konwu | 80 | 67,696 → 72,695 | 24.8→23.0 | 30.3→28.2 | 5.2→5.3 | 11.0→13.9 | 7.4→7.2 | 7.7→7.0 | 9.8→9.1 | 3.8→3.8 | 0.0→2.5 | 3,736 → 6,750 |
| Konwu | 100 | 99,797 → 107,345 | 24.8→23.0 | 26.9→25.0 | 8.6→8.5 | 9.0→11.4 | 6.8→6.5 | 10.9→10.0 | 8.5→7.9 | 4.5→4.5 | 0.0→3.1 | 5,231 → 9,128 |
| Konwu | MAX | 120,269 → 130,723 | 23.8→21.9 | 23.8→21.8 | 15.1→14.8 | 8.2→10.5 | 7.4→7.0 | 10.2→9.2 | 7.5→6.9 | 4.2→4.1 | 0.0→3.9 | 6,149 → 11,132 |
| Grosk | 30 | 14,612 → 15,144 | 28.0→27.0 | 39.1→37.6 | 0.0→0.0 | 1.1→2.8 | 11.4→11.2 | 2.6→2.5 | 17.6→16.9 | 0.2→0.2 | 0.0→1.8 | 16 → 297 |
| Grosk | 50 | 28,155 → 29,623 | 27.3→25.9 | 39.7→37.6 | 1.1→1.1 | 3.9→5.8 | 9.5→9.4 | 2.8→2.6 | 14.7→13.9 | 1.1→1.1 | 0.0→2.7 | 260 → 944 |
| Grosk | 80 | 61,530 → 68,038 | 26.8→24.2 | 32.6→29.4 | 3.8→4.1 | 6.4→11.7 | 7.4→7.7 | 8.4→6.9 | 10.6→9.6 | 4.1→3.8 | 0.0→2.6 | 1,934 → 6,453 |
| Grosk | 100 | 88,505 → 97,642 | 26.9→24.4 | 29.3→26.6 | 5.9→6.1 | 5.3→9.8 | 6.6→6.9 | 11.8→10.0 | 9.3→8.4 | 4.9→4.6 | 0.0→3.4 | 2,596 → 8,102 |
| Grosk | MAX | 97,207 → 109,228 | 27.0→24.0 | 27.0→24.0 | 9.7→10.0 | 4.9→9.5 | 6.1→6.1 | 11.8→9.7 | 8.6→7.6 | 4.8→4.4 | 0.0→4.6 | 2,694 → 9,288 |
| Orryn | 30 | 15,645 → 16,154 | 27.4→26.4 | 38.4→37.1 | 0.0→0.0 | 1.3→3.0 | 11.4→11.1 | 3.9→3.8 | 17.2→16.5 | 0.3→0.3 | 0.0→1.8 | 32 → 290 |
| Orryn | 50 | 30,624 → 32,061 | 25.7→24.5 | 37.3→35.5 | 3.3→3.1 | 4.8→6.8 | 9.7→9.1 | 3.9→3.7 | 13.8→13.1 | 1.5→1.6 | 0.0→2.5 | 405 → 1,045 |
| Orryn | 80 | 75,518 → 80,113 | 22.3→21.0 | 27.1→25.5 | 7.8→7.5 | 12.0→14.4 | 6.9→6.2 | 10.1→9.6 | 8.8→8.3 | 5.0→5.2 | 0.0→2.2 | 4,645 → 7,154 |
| Orryn | 100 | 112,628 → 119,552 | 21.7→20.4 | 23.8→22.4 | 11.4→10.9 | 9.7→11.5 | 6.0→5.4 | 14.0→13.4 | 7.5→7.0 | 5.8→6.0 | 0.0→2.8 | 6,594 → 9,699 |
| Orryn | MAX | 131,848 → 140,889 | 20.6→19.3 | 20.8→19.4 | 19.6→18.6 | 8.7→10.3 | 5.9→5.2 | 12.6→12.0 | 6.5→6.1 | 5.3→5.4 | 0.0→3.6 | 7,208 → 10,651 |

A separate Max-level check covered all 61 roster heroes with the same saved Temper progression. No declines in total card power, Equipment marginal, or Temper 0→30 marginal were observed in these fixtures. This check is on full cards, not a claim that every individual core stat is unchanged.

## Power gates

Authored recommendations and thresholds stay where they are. Campaign and leaderboards read full card power. Vault review, Tower, Mines and the Witch’s Hut read talent-less decision power (excluding the Journal). All five fixture lines remain above their Vault review threshold.

| Cmd | Campaign stage / rec. | Vault floor / card rec. / 80% threshold | Full card / owned board | Decision sum | Tower floor | Mine tier | Hut refill cost | Top card board |
|---|---|---|---|---|---|---|---|---|
| 30 | 40 / 22,602 | 20 / 178,360 / 29,816 | 75,493→77,992 | 49,789→51,038 | 24→24 | 9→9 | grosk 946→974, konwu 983→1,007, orryn 1,045→1,071 | 15,828→16,324 |
| 50 | 70 / 40,081 | 40 / 342,519 / 54,016 | 148,143→155,267 | 95,433→98,807 | 28→28 | 10→10 | grosk 1,755→1,827, konwu 1,774→1,845, orryn 1,997→2,066 | 32,248→33,552 |
| 80 | 110 / 141,913 | 65 / 710,958 / 116,437 | 354,915→383,608 | 253,052→272,994 | 34→34 | 12→12 | grosk 4,168→4,644, konwu 4,711→5,036, orryn 5,499→5,783 | 82,584→89,012 |
| 100 | 150 / 189,067 | 90 / 1,134,368 / 182,080 | 528,507→570,622 | 390,442→416,308 | 36→37 | 13→13 | grosk 6,224→6,813, konwu 7,164→7,594, orryn 8,477→8,844 | 126,773→136,125 |
| MAX | 160 / 192,475 | 100 / 1,438,682 / 233,077 | 623,627→678,167 | 474,689→504,227 | 38→38 | 13→13 | grosk 7,025→7,727, konwu 8,814→9,360, orryn 10,274→10,678 | 154,190→165,367 |

## Combat duration and timeouts

Elapsed time includes fight entry and wave changes. Each row is four paired seeds. Guild raids intentionally use the 90-second attempt window. The test takes no shortcuts around the boss HP pool. No new timed-out fights were observed in these fixtures.

| Cmd | Mode | Before elapsed and time limits | After elapsed and time limits | Mean raid damage |
|---|---|---|---|---|
| 30 | arena | 13.53s, 0/4 | 14.22s, 0/4 | — |
| 30 | campaign | 74.17s, 0/4 | 72.95s, 0/4 | — |
| 30 | vault | 55.81s, 0/4 | 54.76s, 0/4 | — |
| 30 | raid | 91.59s, 4/4 | 91.59s, 4/4 | 26,508 → 27,699 |
| 50 | arena | 16.24s, 0/4 | 16.15s, 0/4 | — |
| 50 | campaign | 61.90s, 0/4 | 59.62s, 0/4 | — |
| 50 | vault | 68.07s, 0/4 | 66.75s, 0/4 | — |
| 50 | raid | 91.59s, 4/4 | 91.59s, 4/4 | 25,430 → 26,830 |
| 80 | arena | 19.15s, 0/4 | 19.83s, 0/4 | — |
| 80 | campaign | 35.41s, 0/4 | 33.78s, 0/4 | — |
| 80 | vault | 97.74s, 0/4 | 91.96s, 0/4 | — |
| 80 | raid | 91.59s, 4/4 | 91.59s, 4/4 | 83,967 → 93,634 |
| 100 | arena | 30.88s, 0/4 | 15.20s, 0/4 | — |
| 100 | campaign | 25.97s, 0/4 | 25.67s, 0/4 | — |
| 100 | vault | 107.51s, 0/4 | 103.42s, 0/4 | — |
| 100 | raid | 91.59s, 4/4 | 91.59s, 4/4 | 145,277 → 160,686 |
| MAX | arena | 14.60s, 0/4 | 15.05s, 0/4 | — |
| MAX | campaign | 30.63s, 0/4 | 30.65s, 0/4 | — |
| MAX | vault | 135.66s, 0/4 | 132.22s, 0/4 | — |
| MAX | raid | 91.59s, 4/4 | 91.59s, 4/4 | 171,936 → 190,194 |

## PvE tank and boss evidence

Tank appearances are keyed by canonical role and retained through removal. PvE tanks are compared within the same seed, unit, and wave. Timings are relative to each tank’s appearance because each wave has its own combat time. Raid boss health carries across attempts in game; these standalone full-health attempts cannot measure an actual boss kill.

| Cmd | Mode | Enemy tank kills | Matched kills | Paired kill time | Enemy tank still alive at limit |
|---|---|---|---|---|---|
| 30 | campaign | 4→4 | 4 | 21.88s → 22.55s (+3.1%) | 0→0 |
| 30 | vault | 8→8 | 8 | 24.01s → 23.48s (-2.2%) | 0→0 |
| 30 | raid | 0→0 | 0 | Not observed | 4→4 |
| 50 | campaign | 20→20 | 20 | 8.10s → 7.83s (-3.4%) | 0→0 |
| 50 | vault | 16→16 | 16 | 5.47s → 5.31s (-2.8%) | 0→0 |
| 50 | raid | 0→0 | 0 | Not observed | 4→4 |
| 80 | campaign | 0→0 | 0 | Not observed | 0→0 |
| 80 | vault | 16→16 | 16 | 13.81s → 14.53s (+5.2%) | 0→0 |
| 80 | raid | 0→0 | 0 | Not observed | 4→4 |
| 100 | campaign | 32→32 | 32 | 3.47s → 3.31s (-4.6%) | 0→0 |
| 100 | vault | 0→0 | 0 | Not observed | 0→0 |
| 100 | raid | 0→0 | 0 | Not observed | 4→4 |
| MAX | campaign | 16→16 | 16 | 3.19s → 3.20s (+0.2%) | 0→0 |
| MAX | vault | 16→16 | 16 | 31.97s → 28.22s (-11.7%) | 0→0 |
| MAX | raid | 0→0 | 0 | Not observed | 4→4 |

## Arena tank guard

Kill times are derived from actual frontline death events. A matched time comparison only includes seeds where the same tank dies on both builds, so the kills column is also shown. A row based on one pair is not broad proof, even when paired timing breaches the 20% guard. Enemy-tank-alive timeouts are tracked separately.

### Standard lineups, 12 seeds

| Cmd | Tank | Kills | Matched kills | Paired average kill time | Tank alive at limit |
|---|---|---|---|---|---|
| 30 | Grosk | 4→4/4 | 4 | 17.44s → 17.34s (-0.6%) | 0→0 |
| 30 | Brannus | 4→4/4 | 4 | 24.23s → 24.23s (+0.0%) | 0→0 |
| 30 | Bloatus | 4→4/4 | 4 | 16.53s → 16.48s (-0.3%) | 0→0 |
| 50 | Grosk | 4→4/4 | 4 | 25.57s → 26.18s (+2.4%) | 0→0 |
| 50 | Brannus | 4→4/4 | 4 | 18.13s → 19.03s (+5.0%) | 0→0 |
| 50 | Bloatus | 4→4/4 | 4 | 16.21s → 17.45s (+7.6%) | 0→0 |
| 80 | Grosk | 3→3/4 | 3 | 17.22s → 13.32s (-22.6%) | 0→0 |
| 80 | Brannus | 4→3/4 | 3 | 20.91s → 18.89s (-9.7%) | 0→0 |
| 80 | Bloatus | 4→4/4 | 4 | 9.45s → 8.73s (-7.6%) | 0→0 |
| 100 | Grosk | 2→1/4 | 1 | 14.84s → 14.84s (+0.0%) | 0→0 |
| 100 | Brannus | 4→4/4 | 4 | 25.63s → 21.08s (-17.8%) | 0→0 |
| 100 | Bloatus | 3→4/4 | 3 | 7.13s → 7.03s (-1.4%) | 0→0 |
| MAX | Grosk | 4→4/4 | 4 | 16.13s → 16.45s (+2.0%) | 0→0 |
| MAX | Brannus | 3→2/4 | 2 | 27.13s → 24.34s (-10.3%) | 0→0 |
| MAX | Bloatus | 3→4/4 | 3 | 9.08s → 9.77s (+7.5%) | 0→0 |

### Mythical-containing lineups, 12 seeds

| Cmd | Tank | Kills | Matched kills | Paired average kill time | Tank alive at limit |
|---|---|---|---|---|---|
| 30 | Grosk | 4→4/4 | 4 | 27.02s → 20.99s (-22.3%) | 0→0 |
| 30 | Brannus | 4→4/4 | 4 | 36.47s → 34.95s (-4.2%) | 0→0 |
| 30 | Bloatus | 4→4/4 | 4 | 10.09s → 9.96s (-1.4%) | 0→0 |
| 50 | Grosk | 3→4/4 | 3 | 27.18s → 27.76s (+2.1%) | 0→0 |
| 50 | Brannus | 1→4/4 | 1 | 43.38s → 50.05s (+15.4%) | 0→0 |
| 50 | Bloatus | 4→4/4 | 4 | 7.49s → 7.12s (-4.9%) | 0→0 |
| 80 | Grosk | 4→4/4 | 4 | 9.08s → 8.99s (-1.0%) | 0→0 |
| 80 | Brannus | 3→2/4 | 2 | 22.13s → 27.52s (+24.4%) **guard breach** | 0→0 |
| 80 | Bloatus | 4→4/4 | 4 | 5.63s → 5.41s (-3.9%) | 0→0 |
| 100 | Grosk | 4→4/4 | 4 | 15.39s → 14.67s (-4.7%) | 0→0 |
| 100 | Brannus | 4→3/4 | 3 | 37.20s → 26.57s (-28.6%) | 0→0 |
| 100 | Bloatus | 4→4/4 | 4 | 6.35s → 5.99s (-5.8%) | 0→0 |
| MAX | Grosk | 4→4/4 | 4 | 18.57s → 12.65s (-31.9%) | 0→0 |
| MAX | Brannus | 1→3/4 | 1 | 45.18s → 66.75s (+47.7%) **guard breach** | 0→0 |
| MAX | Bloatus | 4→4/4 | 4 | 6.34s → 5.62s (-11.4%) | 0→0 |

### Larger Mythical-containing lineups, 36 seeds

| Cmd | Tank | Kills | Matched kills | Paired average kill time | Tank alive at limit |
|---|---|---|---|---|---|
| 30 | Grosk | 12→12/12 | 12 | 26.37s → 21.68s (-17.8%) | 0→0 |
| 30 | Brannus | 12→12/12 | 12 | 31.03s → 31.16s (+0.4%) | 0→0 |
| 30 | Bloatus | 12→12/12 | 12 | 8.50s → 8.37s (-1.5%) | 0→0 |
| 50 | Grosk | 11→12/12 | 11 | 31.42s → 31.13s (-0.9%) | 0→0 |
| 50 | Brannus | 7→11/12 | 7 | 62.88s → 49.26s (-21.7%) | 0→0 |
| 50 | Bloatus | 12→12/12 | 12 | 7.43s → 7.15s (-3.9%) | 0→0 |
| 80 | Grosk | 11→11/12 | 11 | 9.06s → 8.97s (-1.0%) | 0→0 |
| 80 | Brannus | 11→9/12 | 9 | 24.26s → 23.01s (-5.1%) | 0→0 |
| 80 | Bloatus | 12→12/12 | 12 | 5.77s → 5.46s (-5.3%) | 0→0 |
| 100 | Grosk | 12→12/12 | 12 | 15.50s → 13.97s (-9.9%) | 0→0 |
| 100 | Brannus | 8→8/12 | 7 | 34.83s → 28.89s (-17.1%) | 0→0 |
| 100 | Bloatus | 12→12/12 | 12 | 6.33s → 6.24s (-1.4%) | 0→0 |
| MAX | Grosk | 12→12/12 | 12 | 16.60s → 12.73s (-23.4%) | 0→0 |
| MAX | Brannus | 3→5/12 | 1 | 45.18s → 66.75s (+47.7%) **guard breach** | 0→0 |
| MAX | Bloatus | 12→12/12 | 12 | 6.38s → 5.89s (-7.6%) | 0→0 |


## Targeted Max Brannus follow-up

72 matched seeds on the same Mythical-containing matchup produced 39 enemy tank kills before and 34 after, with 23 seeds producing tank kills in both versions. Their paired kill time was 49.33s → 53.13s (+7.7%), within the +20% guard. Timeouts were 0 → 0. This resolves the small-sample speed concern but the lower kill count is still material and should be visible to Claude.

- Supplemental Cmd 80 campaign: 12 paired frontline deaths, 4.91s → 4.57s (-6.9%).
- Supplemental Cmd 100 vault: 12 paired frontline deaths, 92.64s → 85.41s (-7.8%).

Candidate only. No deployment or integration requested by this report.
