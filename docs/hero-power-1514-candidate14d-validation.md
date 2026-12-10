# Hero power 1514 candidate 14d — review only

The chosen Equipment baseline preserves the v1513 earned item amounts, adds flat damage at later Temper and Resonance, and adds existing Defense/HP/MR stats on ranged protective gear. It does not increase Tank defense or cut legacy paid power. New offensive gear bonuses for healers go into basic attack damage rather than increasing healing or shielding. Current release is unchanged.

| Original mix | Konwu Max equipment | Worst standard tank time | Worst Mythical tank time | Decision |
| --- | ---: | ---: | ---: | --- |
| Damage only 7a | 13.89% | +29.48% | +74.85% | Hold |
| Damage plus defense 6a | 13.33% | +15.16% | +19.95% | Hold. Cmd 80 Mythical Brannus kills dropped 29 to 14. |
| By slot 7c | 13.09% | +21.29% | +21.55% | Hold |
| Later offense plus ranged defense 14d | 13.9% | +4.12% | +10.57% | Selected to continue local validation. |

Training and holdout deaths are shown separately rather than inferred from matched timing. Each group has 36 seeds per frontline at each stage. In the independent holdout, standard kills rose 499 to 502 and Mythical kills dropped 497 to 466 even though no matched row exceeded the timing guard. The largest holdout concern is Max Brannus (24 to 8 kills, matched timing −11.14%). Cmd 80 Brannus was 30 to 19 kills (−3.71%). This is a remaining release review item, not a clean all-outcome pass. No arena timeout increased. The authored raid attempt always reaches its planned 90-second limit and is not a new timeout. All 61 max-power roster cards, Equipment marginals and Temper marginals stayed level or increased.

The later Temper layer uses quality step × 0.78 × max(0, T−22) × 30/8, modulated by 0.65 for Tanks and 0.60 for Assassins. The extra Resonance offense is 12 × max(0, rank−7) × 10/3. The existing class-appropriate flat armor-piece protection is listed in the canonical catalog. The stable craft model uses a single authored slot per rarity. The existing one-quality dev-bot loadout discrepancy was flagged separately and this candidate does not change it.

Mythical composition and hidden bonuses are not included in this gear commit. Do not deploy this branch without Phil's approval. A subsequent review must distinguish exact sampled timings, actual completed kills and independent-seed outcome sensitivity.

## Holdout details

```text
14d
standard worst: 80 grosk +9.01% kills 30->34 pairs 29 timeouts 0->0 | drop: 100 brannus -11.85% kills 35->31 pairs 31 timeouts 0->0
  30 brannus +0.00% kills 35->35 pairs 35 timeouts 0->0 50 brannus +0.21% kills 36->36 pairs 36 timeouts 0->0 80 brannus -8.38% kills 35->35 pairs 34 timeouts 0->0 100 brannus -11.85% kills 35->31 pairs 31 timeouts 0->0 MAX brannus -34.37% kills 30->34 pairs 29 timeouts 0->0
  kills 499 -> 502 breaches 0 timeouts 0 -> 0
mythical worst: 100 brannus +5.19% kills 25->15 pairs 13 timeouts 0->0 | drop: MAX brannus -11.14% kills 24->8 pairs 7 timeouts 0->0
  30 brannus +0.07% kills 36->36 pairs 36 timeouts 0->0 50 brannus -9.14% kills 26->29 pairs 23 timeouts 0->0 80 brannus -3.71% kills 30->19 pairs 19 timeouts 0->0 100 brannus +5.19% kills 25->15 pairs 13 timeouts 0->0 MAX brannus -11.14% kills 24->8 pairs 7 timeouts 0->0
  kills 497 -> 466 breaches 0 timeouts 0 -> 0
```

## Exact candidate tables


All relative changes compare with v1513 4523df66d, not Candidate 5. Exact Shapley uses 512 subsets per row and excludes the base card.

| Hero | Cmd | Power | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Konwu | 30 | 14,978 → 15,229 | 27.6 → 27.1 | 38.4 → 37.7 | 0.0 → 0.0 | 1.8 → 1.8 | 12.0 → 11.8 | 2.6 → 2.5 | 17.3 → 17.0 | 0.2 → 0.2 | 0.0 → 1.8 |
| Konwu | 50 | 28,378 → 29,161 | 27.3 → 26.5 | 39.7 → 38.6 | 1.2 → 1.2 | 3.2 → 3.1 | 10.1 → 9.8 | 2.8 → 2.7 | 14.6 → 14.2 | 1.1 → 1.2 | 0.0 → 2.7 |
| Konwu | 80 | 67,696 → 73,401 | 24.8 → 22.8 | 30.3 → 27.9 | 5.2 → 5.2 | 11.0 → 14.7 | 7.4 → 7.1 | 7.7 → 7.0 | 9.8 → 9.0 | 3.8 → 3.8 | 0.0 → 2.4 |
| Konwu | 100 | 99,797 → 113,288 | 24.8 → 21.8 | 26.9 → 23.7 | 8.6 → 8.5 | 9.0 → 15.1 | 6.8 → 6.4 | 10.9 → 9.6 | 8.5 → 7.5 | 4.5 → 4.4 | 0.0 → 2.9 |
| Konwu | MAX | 120,269 → 137,965 | 23.8 → 20.7 | 23.8 → 20.7 | 15.1 → 14.9 | 8.2 → 13.9 | 7.4 → 6.8 | 10.2 → 8.8 | 7.5 → 6.6 | 4.2 → 4.0 | 0.0 → 3.7 |
| Grosk | 30 | 14,612 → 14,863 | 28.0 → 27.5 | 39.1 → 38.4 | 0.0 → 0.0 | 1.1 → 1.0 | 11.4 → 11.2 | 2.6 → 2.6 | 17.6 → 17.3 | 0.2 → 0.2 | 0.0 → 1.9 |
| Grosk | 50 | 28,155 → 28,939 | 27.3 → 26.5 | 39.7 → 38.6 | 1.1 → 1.1 | 3.9 → 3.8 | 9.5 → 9.2 | 2.8 → 2.7 | 14.7 → 14.2 | 1.1 → 1.1 | 0.0 → 2.7 |
| Grosk | 80 | 61,530 → 66,685 | 26.8 → 24.7 | 32.6 → 30.0 | 3.8 → 3.9 | 6.4 → 10.3 | 7.4 → 7.3 | 8.4 → 7.3 | 10.6 → 9.8 | 4.1 → 3.9 | 0.0 → 2.7 |
| Grosk | 100 | 88,505 → 99,728 | 26.9 → 23.8 | 29.3 → 26.0 | 5.9 → 6.1 | 5.3 → 11.5 | 6.6 → 6.6 | 11.8 → 9.9 | 9.3 → 8.2 | 4.9 → 4.6 | 0.0 → 3.3 |
| Grosk | MAX | 97,207 → 111,475 | 27.0 → 23.5 | 27.0 → 23.5 | 9.7 → 10.0 | 4.9 → 11.1 | 6.1 → 5.9 | 11.8 → 9.6 | 8.6 → 7.5 | 4.8 → 4.4 | 0.0 → 4.5 |
| Orryn | 30 | 15,645 → 15,909 | 27.4 → 26.8 | 38.4 → 37.7 | 0.0 → 0.0 | 1.3 → 1.4 | 11.4 → 11.2 | 3.9 → 3.9 | 17.2 → 16.8 | 0.3 → 0.3 | 0.0 → 1.8 |
| Orryn | 50 | 30,624 → 31,510 | 25.7 → 24.9 | 37.3 → 36.1 | 3.3 → 3.2 | 4.8 → 5.0 | 9.7 → 9.3 | 3.9 → 3.8 | 13.8 → 13.4 | 1.5 → 1.6 | 0.0 → 2.6 |
| Orryn | 80 | 75,518 → 80,255 | 22.3 → 20.9 | 27.1 → 25.5 | 7.8 → 7.4 | 12.0 → 14.1 | 6.9 → 6.7 | 10.1 → 9.6 | 8.8 → 8.3 | 5.0 → 5.2 | 0.0 → 2.2 |
| Orryn | 100 | 112,628 → 123,564 | 21.7 → 19.7 | 23.8 → 21.7 | 11.4 → 10.7 | 9.7 → 13.5 | 6.0 → 5.8 | 14.0 → 13.1 | 7.5 → 6.8 | 5.8 → 5.9 | 0.0 → 2.7 |
| Orryn | MAX | 131,848 → 144,800 | 20.6 → 18.7 | 20.8 → 18.9 | 19.6 → 18.2 | 8.7 → 12.0 | 5.9 → 5.5 | 12.6 → 11.8 | 6.5 → 5.9 | 5.3 → 5.3 | 0.0 → 3.5 |

| Max | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Phil target | 21 | 21 | 14 | 14 | 8 | 7 | 6 | 5 | 4 |
| Konwu | 20.70 | 20.68 | 14.86 | 13.93 | 6.85 | 8.76 | 6.56 | 3.99 | 3.67 |

## Power gates

| Cmd | Campaign | Vault card / review threshold | Decision power | Tower | Mine | Hut cost | Leaderboard top |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 40 / 22,602 | 178,360 / 29,816 | 49,789 → 49,838 | 24 → 24 | 9 → 9 | grosk: 946 → 946, konwu: 983 → 983, orryn: 1,045 → 1,047 | 15,828 → 16,080 |
| 50 | 70 / 40,081 | 342,519 / 54,016 | 95,433 → 95,991 | 28 → 28 | 10 → 10 | grosk: 1,755 → 1,758, konwu: 1,774 → 1,777, orryn: 1,997 → 2,011 | 32,248 → 33,052 |
| 80 | 110 / 141,913 | 710,958 / 116,437 | 253,052 → 271,651 | 34 → 34 | 12 → 12 | grosk: 4,168 → 4,509, konwu: 4,711 → 5,106, orryn: 5,499 → 5,797 | 82,584 → 88,387 |
| 100 | 150 / 189,067 | 1,134,368 / 182,080 | 390,442 → 437,534 | 36 → 37 | 13 → 13 | grosk: 6,224 → 7,022, konwu: 7,164 → 8,188, orryn: 8,477 → 9,246 | 126,773 → 140,949 |
| MAX | 160 / 192,475 | 1,438,682 / 233,077 | 474,689 → 528,614 | 38 → 38 | 13 → 13 | grosk: 7,025 → 7,952, konwu: 8,814 → 10,084, orryn: 10,274 → 11,069 | 154,190 → 170,552 |

Roster card declines (0/61): none

Roster gear declines (0/61): none

Roster temper declines (0/61): none

## Pacing and time limits

| Cmd | Mode | Before | After | Raid damage |
| --- | --- | --- | --- | --- |
| 30 | arena | 13.53s / 0/4 at limit | 13.58s / 0/4 at limit | — |
| 30 | campaign | 74.17s / 0/4 at limit | 74.17s / 0/4 at limit | — |
| 30 | vault | 55.81s / 0/4 at limit | 55.81s / 0/4 at limit | — |
| 30 | raid | 91.59s / 4/4 at limit | 91.59s / 4/4 at limit | 26,508 → 26,508 |
| 50 | arena | 16.24s / 0/4 at limit | 16.24s / 0/4 at limit | — |
| 50 | campaign | 61.90s / 0/4 at limit | 61.77s / 0/4 at limit | — |
| 50 | vault | 68.07s / 0/4 at limit | 67.94s / 0/4 at limit | — |
| 50 | raid | 91.59s / 4/4 at limit | 91.59s / 4/4 at limit | 25,430 → 25,516 |
| 80 | arena | 19.15s / 0/4 at limit | 18.89s / 0/4 at limit | — |
| 80 | campaign | 35.41s / 0/4 at limit | 34.08s / 0/4 at limit | — |
| 80 | vault | 97.74s / 0/4 at limit | 89.02s / 0/4 at limit | — |
| 80 | raid | 91.59s / 4/4 at limit | 91.59s / 4/4 at limit | 83,967 → 97,582 |
| 100 | arena | 30.88s / 0/4 at limit | 15.01s / 0/4 at limit | — |
| 100 | campaign | 25.97s / 0/4 at limit | 25.34s / 0/4 at limit | — |
| 100 | vault | 107.51s / 0/4 at limit | 95.13s / 0/4 at limit | — |
| 100 | raid | 91.59s / 4/4 at limit | 91.59s / 4/4 at limit | 145,277 → 190,158 |
| MAX | arena | 14.60s / 0/4 at limit | 14.99s / 0/4 at limit | — |
| MAX | campaign | 30.63s / 0/4 at limit | 28.18s / 0/4 at limit | — |
| MAX | vault | 135.66s / 0/4 at limit | 120.90s / 0/4 at limit | — |
| MAX | raid | 91.59s / 4/4 at limit | 91.59s / 4/4 at limit | 171,936 → 223,682 |

## Standard arena tank guard

| Cmd | Tank | Paired kills | Paired mean | Change | All tank kills | Tank alive at limit | Wins |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | grosk | 36 | 17.08s → 17.13s | +0.3% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 30 | brannus | 36 | 18.27s → 18.19s | -0.5% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 30 | bloatus | 36 | 13.42s → 13.76s | +2.5% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 50 | grosk | 36 | 22.26s → 21.32s | -4.2% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 50 | brannus | 36 | 17.73s → 17.60s | -0.7% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 50 | bloatus | 36 | 13.02s → 13.55s | +4.1% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 80 | grosk | 32 | 28.75s → 18.69s | -35.0% | 33 → 33 / 36 | 0 → 0 | 33 → 33 |
| 80 | brannus | 33 | 24.44s → 21.29s | -12.9% | 33 → 33 / 36 | 0 → 0 | 33 → 33 |
| 80 | bloatus | 31 | 9.45s → 8.24s | -12.7% | 31 → 33 / 36 | 0 → 0 | 30 → 30 |
| 100 | grosk | 26 | 23.18s → 11.75s | -49.3% | 30 → 28 / 36 | 0 → 0 | 30 → 28 |
| 100 | brannus | 22 | 35.76s → 25.40s | -29.0% | 25 → 27 / 36 | 0 → 0 | 25 → 27 |
| 100 | bloatus | 28 | 9.99s → 6.70s | -32.9% | 29 → 31 / 36 | 0 → 0 | 29 → 29 |
| MAX | grosk | 33 | 19.01s → 13.84s | -27.2% | 35 → 33 / 36 | 0 → 0 | 35 → 33 |
| MAX | brannus | 31 | 37.88s → 38.14s | +0.7% | 35 → 32 / 36 | 0 → 0 | 35 → 32 |
| MAX | bloatus | 29 | 12.78s → 9.30s | -27.2% | 31 → 33 / 36 | 0 → 0 | 31 → 33 |

## Mythical lineups arena tank guard

| Cmd | Tank | Paired kills | Paired mean | Change | All tank kills | Tank alive at limit | Wins |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | grosk | 36 | 23.78s → 23.79s | +0.0% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 30 | brannus | 36 | 32.39s → 32.05s | -1.1% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 30 | bloatus | 36 | 8.50s → 8.51s | +0.1% | 36 → 36 / 36 | 0 → 0 | 33 → 34 |
| 50 | grosk | 35 | 32.67s → 31.47s | -3.7% | 35 → 36 / 36 | 0 → 0 | 35 → 36 |
| 50 | brannus | 20 | 57.29s → 44.96s | -21.5% | 23 → 31 / 36 | 0 → 0 | 23 → 31 |
| 50 | bloatus | 36 | 7.18s → 7.17s | -0.1% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 80 | grosk | 32 | 10.71s → 11.17s | +4.3% | 33 → 34 / 36 | 0 → 0 | 32 → 33 |
| 80 | brannus | 24 | 30.36s → 24.74s | -18.5% | 29 → 25 / 36 | 0 → 0 | 29 → 25 |
| 80 | bloatus | 36 | 5.71s → 5.38s | -5.9% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 100 | grosk | 36 | 15.20s → 14.60s | -3.9% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| 100 | brannus | 15 | 33.26s → 33.79s | +1.6% | 21 → 17 / 36 | 0 → 0 | 20 → 16 |
| 100 | bloatus | 36 | 6.52s → 5.49s | -15.8% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| MAX | grosk | 36 | 15.89s → 12.97s | -18.4% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
| MAX | brannus | 5 | 71.83s → 79.42s | +10.6% | 14 → 10 / 36 | 0 → 0 | 13 → 9 |
| MAX | bloatus | 36 | 6.58s → 5.52s | -16.1% | 36 → 36 / 36 | 0 → 0 | 36 → 36 |
