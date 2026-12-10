# Hero Power candidate 2 — validation, not deployed

Baseline is v1513 at 4523df66d. Four-seed replay and three-tank arena verification use fixed test accounts, not production data. Do not integrate this candidate: some matched arena kill times breached the 20% guard. The wider CPU suite was queued separately.

## Card power at five progression stages

Each share below is an exact nine-system Shapley calculation over all 512 combinations, using the real server card function. The denominator is allocable power after removing the base level-1 hero. The percentages are shown as before → after. Journal completion is a fixture at 5/15/35/65/100% across the five stages; combat fixtures have actual glyph allocations. Temper 0→30 marginal includes associated Resonance ranks and should not be added to the equipment share twice. Cmd30–100 use their saved fixture Temper levels on both versions.

Targets at Max: Glyphs 21%, Talents 21%, Prayer 14%, Equipment 14%, Level 8%, Stars 7%, Skills 6%, Academy 5%, Journal 4%. Glyphs and Talents are the two largest contributors for all 15 candidate rows. No cuts to the existing Glyph, Talent, Prayer, Level, Star or Skill curves were made to force the ratio. Prayer class spread remains, and Stars are above the guide, especially for Orryn.

| Hero | Cmd | Card power | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal | Temper marginal |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Konwu | 30 | 14,978 → 15,586 (+4.1%) | 27.6→26.4 | 38.4→36.8 | 0.0→0.0 | 1.8→4.1 | 12.0→11.7 | 2.6→2.5 | 17.3→16.6 | 0.2→0.2 | 0.0→1.8 | 29→386 |
| Konwu | 50 | 28,378 → 30,240 (+6.6%) | 27.3→25.5 | 39.7→37.1 | 1.2→1.2 | 3.2→6.6 | 10.1→9.6 | 2.8→2.6 | 14.6→13.7 | 1.1→1.1 | 0.0→2.6 | 218→1,297 |
| Konwu | 80 | 67,696 → 74,545 (+10.1%) | 24.8→22.5 | 30.3→27.4 | 5.2→5.2 | 11.0→16.2 | 7.4→6.7 | 7.7→6.9 | 9.8→8.9 | 3.8→3.8 | 0.0→2.4 | 3,736→8,600 |
| Konwu | 100 | 99,797 → 109,409 (+9.6%) | 24.8→22.5 | 26.9→24.5 | 8.6→8.4 | 9.0→13.3 | 6.8→6.1 | 10.9→9.9 | 8.5→7.8 | 4.5→4.5 | 0.0→3.0 | 5,231→11,192 |
| Konwu | MAX | 120,269 → 133,022 (+10.6%) | 23.8→21.5 | 23.8→21.5 | 15.1→14.7 | 8.2→12.1 | 7.4→6.6 | 10.2→9.0 | 7.5→6.8 | 4.2→4.1 | 0.0→3.8 | 6,149→13,431 |
| Grosk | 30 | 14,612 → 15,255 (+4.4%) | 28.0→26.7 | 39.1→37.3 | 0.0→0.0 | 1.1→3.5 | 11.4→11.2 | 2.6→2.5 | 17.6→16.8 | 0.2→0.2 | 0.0→1.8 | 16→408 |
| Grosk | 50 | 28,155 → 29,983 (+6.5%) | 27.3→25.6 | 39.7→37.2 | 1.1→1.1 | 3.9→6.9 | 9.5→9.3 | 2.8→2.5 | 14.7→13.7 | 1.1→1.1 | 0.0→2.6 | 260→1,304 |
| Grosk | 80 | 61,530 → 70,051 (+13.8%) | 26.8→23.5 | 32.6→28.5 | 3.8→4.1 | 6.4→14.2 | 7.4→7.3 | 8.4→6.8 | 10.6→9.3 | 4.1→3.7 | 0.0→2.5 | 1,934→8,466 |
| Grosk | 100 | 88,505 → 100,112 (+13.1%) | 26.9→23.7 | 29.3→25.9 | 5.9→6.1 | 5.3→11.9 | 6.6→6.5 | 11.8→9.8 | 9.3→8.2 | 4.9→4.5 | 0.0→3.3 | 2,596→10,572 |
| Grosk | MAX | 97,207 → 111,879 (+15.1%) | 27.0→23.4 | 27.0→23.4 | 9.7→10.0 | 4.9→11.5 | 6.1→5.8 | 11.8→9.5 | 8.6→7.4 | 4.8→4.4 | 0.0→4.5 | 2,694→11,939 |
| Orryn | 30 | 15,645 → 16,297 (+4.2%) | 27.4→26.1 | 38.4→36.7 | 0.0→0.0 | 1.3→4.1 | 11.4→10.9 | 3.9→3.8 | 17.2→16.4 | 0.3→0.3 | 0.0→1.8 | 32→433 |
| Orryn | 50 | 30,624 → 32,502 (+6.1%) | 25.7→24.1 | 37.3→34.9 | 3.3→3.1 | 4.8→8.4 | 9.7→8.7 | 3.9→3.7 | 13.8→12.9 | 1.5→1.6 | 0.0→2.5 | 405→1,486 |
| Orryn | 80 | 75,518 → 82,221 (+8.9%) | 22.3→20.4 | 27.1→24.8 | 7.8→7.4 | 12.0→17.2 | 6.9→5.5 | 10.1→9.4 | 8.8→8.1 | 5.0→5.1 | 0.0→2.2 | 4,645→9,262 |
| Orryn | 100 | 112,628 → 121,766 (+8.1%) | 21.7→20.0 | 23.8→22.0 | 11.4→10.8 | 9.7→13.7 | 6.0→4.7 | 14.0→13.2 | 7.5→6.9 | 5.8→6.0 | 0.0→2.7 | 6,594→11,913 |
| Orryn | MAX | 131,848 → 143,102 (+8.5%) | 20.6→18.9 | 20.8→19.1 | 19.6→18.4 | 8.7→12.2 | 5.9→4.6 | 12.6→11.8 | 6.5→6.0 | 5.3→5.4 | 0.0→3.5 | 7,208→12,864 |

## Fixed thresholds and moving player values

The draft does not recalibrate authored targets or progression thresholds. Campaign and leaderboard read full card power. Vault review, tower, mines, and Witch’s Hut price the no-Talents/no-Journal decision power. Arena and raid wins are resolved by combat rather than a new numeric gate. Values below use a five-hero fixture.

| Cmd | Campaign stage / rec. | Vault floor / card rec. / review 80% | Card sum / owned board fixture | Decision sum | Tower floor | Mine tier | Hut full refill cost | Top card board |
|---|---|---|---|---|---|---|---|---|
| 30 | 40 / 22,602 | 20 / 178,360 / 29,816 | 75,493→78,599 | 49,789→51,645 | 24→24 | 9→9 | grosk 946→985, konwu 983→1,019, orryn 1,045→1,085 | 15,828→16,456 |
| 50 | 70 / 40,081 | 40 / 342,519 / 54,016 | 148,143→156,956 | 95,433→100,516 | 28→28 | 10→10 | grosk 1,755→1,863, konwu 1,774→1,885, orryn 1,997→2,112 | 32,248→33,859 |
| 80 | 110 / 141,913 | 65 / 710,958 / 116,437 | 354,915→389,935 | 253,052→279,558 | 34→34 | 12→12 | grosk 4,168→4,845, konwu 4,711→5,221, orryn 5,499→6,003 | 82,584→88,167 |
| 100 | 150 / 189,067 | 90 / 1,134,368 / 182,080 | 528,507→574,812 | 390,442→420,850 | 36→37 | 13→13 | grosk 6,224→7,060, konwu 7,164→7,800, orryn 8,477→9,078 | 126,773→132,643 |
| MAX | 160 / 192,475 | 100 / 1,438,682 / 233,077 | 623,627→680,829 | 474,689→507,241 | 38→38 | 13→13 | grosk 7,025→7,992, konwu 8,814→9,590, orryn 10,274→10,911 | 154,190→159,995 |

All five sample Vault lines remain above the review threshold. The authoring tables are unchanged. This is not a full live leaderboard rerank.

## Fight length and timeout results

Elapsed seconds include animation entry and wave changes. Guild Raid is an intended 90-second damage window and counts as a time limit by design, not a regression. Four matching seeds per mode and stage.

| Cmd | Mode | Before elapsed / time limits | After elapsed / time limits | Raid mean damage |
|---|---|---|---|---|
| 30 | arena | 13.53s / 0/4 | 14.23s / 0/4 | — |
| 30 | campaign | 74.17s / 0/4 | 72.42s / 0/4 | — |
| 30 | vault | 55.81s / 0/4 | 54.23s / 0/4 | — |
| 30 | raid | 91.59s / 4/4 | 91.59s / 4/4 | 26,508→28,036 |
| 50 | arena | 16.24s / 0/4 | 16.56s / 0/4 | — |
| 50 | campaign | 61.90s / 0/4 | 59.57s / 0/4 | — |
| 50 | vault | 68.07s / 0/4 | 66.63s / 0/4 | — |
| 50 | raid | 91.59s / 4/4 | 91.59s / 4/4 | 25,430→26,606 |
| 80 | arena | 19.15s / 0/4 | 24.82s / 0/4 | — |
| 80 | campaign | 35.41s / 0/4 | 35.32s / 0/4 | — |
| 80 | vault | 97.74s / 0/4 | 89.89s / 0/4 | — |
| 80 | raid | 91.59s / 4/4 | 91.59s / 4/4 | 83,967→94,960 |
| 100 | arena | 30.88s / 0/4 | 17.51s / 0/4 | — |
| 100 | campaign | 25.97s / 0/4 | 26.01s / 0/4 | — |
| 100 | vault | 107.51s / 0/4 | 102.82s / 0/4 | — |
| 100 | raid | 91.59s / 4/4 | 91.59s / 4/4 | 145,277→154,517 |
| MAX | arena | 14.60s / 0/4 | 17.81s / 0/4 | — |
| MAX | campaign | 30.63s / 0/4 | 30.74s / 0/4 | — |
| MAX | vault | 135.66s / 0/4 | 131.31s / 0/4 | — |
| MAX | raid | 91.59s / 4/4 | 91.59s / 4/4 | 171,936→184,749 |

## Arena frontline stress check

Twelve fixed seeds per Cmd stage split between Grosk, Brannus and Bloatus, with stable opposing support. Death telemetry retains unit references so final deaths are included after a unit is removed. Matched averages only count seeds where the same tank dies in both runs, and the kills column makes censoring visible. No arena runs reached the time cap in these samples. The boss in matched guild-raid fixtures survives the planned window in both versions, so raid kill time is not observed.

| Cmd | Tank | Kills | Matched kills | Paired kill time |
|---|---|---|---|---|
| 30 | Grosk | 4→4/4 | 4 | 17.44s → 17.34s (-0.5%) |
| 30 | Brannus | 4→4/4 | 4 | 24.23s → 22.81s (-5.9%) |
| 30 | Bloatus | 4→4/4 | 4 | 16.53s → 14.06s (-14.9%) |
| 50 | Grosk | 4→4/4 | 4 | 25.57s → 23.32s (-8.8%) |
| 50 | Brannus | 4→4/4 | 4 | 18.13s → 24.24s (+33.7%) |
| 50 | Bloatus | 4→4/4 | 4 | 16.21s → 16.40s (+1.2%) |
| 80 | Grosk | 3→4/4 | 3 | 17.22s → 11.79s (-31.5%) |
| 80 | Brannus | 4→4/4 | 4 | 32.47s → 15.68s (-51.7%) |
| 80 | Bloatus | 4→4/4 | 4 | 9.45s → 9.00s (-4.8%) |
| 100 | Grosk | 2→3/4 | 1 | 40.18s → 15.47s (-61.5%) |
| 100 | Brannus | 4→2/4 | 2 | 25.86s → 65.79s (+154.4%) |
| 100 | Bloatus | 3→4/4 | 3 | 7.13s → 14.15s (+98.3%) |
| MAX | Grosk | 4→3/4 | 3 | 16.12s → 35.21s (+118.4%) |
| MAX | Brannus | 3→3/4 | 2 | 27.13s → 18.44s (-32.0%) |
| MAX | Bloatus | 3→2/4 | 1 | 10.33s → 7.74s (-25.1%) |

Guard breaches include Cmd50 Brannus, Cmd100 Brannus and Bloatus, and Max Grosk. Hold this fit. Further offensive redistribution and matched arena tests are in progress.
