# Candidate 20a · review-only Heroes balance

20a passes the current two-seed-set tank guard relative to the live baseline, but it is **not a release candidate**. The broader registered CPU suite exposed a Vault 95 regression. Keep this as a measured trade-off, not a fallback to ship. Do not deploy without Phil’s approval. No personal Mythical effect or affinity change is present.

## Progression shares

Exact Konwu attribution over 512 subsets per command stage, excluding base power.

| Command | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 27.01 | 37.62 | 0.0 | 1.79 | 12.08 | 2.51 | 16.94 | 0.21 | 1.83 |
| 50 | 26.38 | 38.41 | 1.21 | 3.14 | 10.04 | 2.71 | 14.16 | 1.23 | 2.71 |
| 80 | 22.73 | 27.77 | 5.22 | 14.6 | 7.3 | 6.98 | 9.01 | 3.96 | 2.43 |
| 100 | 21.69 | 23.6 | 8.56 | 15.05 | 6.55 | 9.59 | 7.48 | 4.57 | 2.9 |
| MAX | 20.63 | 20.61 | 14.89 | 13.84 | 6.97 | 8.72 | 6.53 | 4.16 | 3.65 |
| Max target | 21 | 21 | 14 | 14 | 8 | 7 | 6 | 5 | 4 |

## Tank outcomes

Each row aggregates 15 fixtures across five command stages, 36 seeds per fixture. Times compare only seeds where both versions killed the first tank. Kill counts include every seed.

| Seed set | Worst matched change | Kills live → candidate | Timeouts live → candidate | Max Brannus kills of 36 |
| --- | --- | --- | --- | --- |
| tanks-standard | +3.85% (50 bloatus) | 498 → 509 | 0 → 0 | 35 → 34 |
| tanks-mythical | +2.03% (80 grosk) | 479 → 502 | 0 → 0 | 14 → 26 |
| holdout-standard | +2.28% (50 bloatus) | 499 → 513 | 0 → 0 | 30 → 32 |
| holdout-mythical | +10.92% (80 brannus) | 497 → 502 | 0 → 0 | 24 → 25 |

Max independent Brannus recovery is **24 → 25/36 vs live** and **8 → 25/36 vs 14d**. Independent Command 80 Brannus goes **30 → 27/36 vs live** and **19 → 27/36 vs 14d**. No timing row exceeded +20%. The current criteria do not claim every finite-sample kill count is identical.

All 61 roster fixtures preserve live-version total card power, Equipment marginal and Temper marginal. Some unshipped 14d gains are deliberately smaller here. The canonical item definitions, legacy multipliers and authored gates stay intact. Campaign, Arena and Vault show 0→0 added timeouts in the sampled matrix; Raid retains the 90-second attempt cap (20→20). Command 100 Tower guidance improves 36→37; mines and authored Campaign/Vault thresholds do not move.

## Mechanics and evidence

Class scale for the new late Temper offense only: Tank 0.20, Assassin 0.25, Support 0.50, Mage 0.05, Marksman 1.0. Mage protective Defense becomes 0.25 times the Temper quality-weighted level and the new Mage protective HP is removed. All legacy earned item amounts remain. Late Resonance offense and all Marksman protection remain. Level offensive growth is ×1.08 for the existing configured hero branches, excluding custom growth and monsters. Academy Attack and Ability bases go from 0.858 to 0.95; other tracks are unchanged.

Source runs are in the scratch results-20a directory and followup-20a-full-guard.json. See hero-power-1514-followup-1210.md for the diagnosis and hero-power-1514-mythical-affinity-review.md for separate Mythical analysis.

## Supplemental Vault regression

Exact commit 7ea504cdc in the registered CPU run failed the 20-boss enrage fight check at Vault 95. The headless probe on the same fixed team and seed confirms the mechanism: on authored health, 14d won and fired Asterion’s 50% ward, while 20a fired it but lost. At twice authored boss health (the existing test stress multiplier), 14d reached 36.28% and fired, while 20a reached only 70.07% before the team died. The ward itself remains unchanged. The test and seed were not weakened. The Attack-only 20c overlay reaches the ward and wins at both authored and doubled health; its complete release review still requires the independent tank trials and exact-commit CPU suite.
