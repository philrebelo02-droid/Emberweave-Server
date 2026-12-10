# Hero power follow-up · 10 December

Review only. Do not deploy. This note records comparisons; this commit does not change runtime behavior.

## Progression shares

Konwu, exact Shapley attribution over all 512 subsets at each stage. Shares exclude base power. The target is a Max target, shown alongside all five observations to make maturation visible.

| Cmd | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 27.1 | 37.7 | 0.0 | 1.8 | 11.8 | 2.5 | 17.0 | 0.2 | 1.8 |
| 50 | 26.5 | 38.6 | 1.2 | 3.1 | 9.8 | 2.7 | 14.2 | 1.2 | 2.7 |
| 80 | 22.8 | 27.9 | 5.2 | 14.7 | 7.1 | 7.0 | 9.0 | 3.8 | 2.4 |
| 100 | 21.8 | 23.7 | 8.5 | 15.1 | 6.4 | 9.6 | 7.5 | 4.4 | 2.9 |
| MAX | 20.7 | 20.7 | 14.9 | 13.9 | 6.8 | 8.8 | 6.6 | 4.0 | 3.7 |
| Max target | 21 | 21 | 14 | 14 | 8 | 7 | 6 | 5 | 4 |

| Max trial | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal | Development Mythical tank kills |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 14d | 20.7 | 20.7 | 14.9 | 13.9 | 6.8 | 8.8 | 6.6 | 4.0 | 3.7 | 477 |
| 15a | 20.6 | 20.5 | 14.9 | 13.8 | 7.1 | 8.7 | 6.5 | 4.3 | 3.6 | 467 |

15a increased level offense scaling to 1.15× and the Academy attack and ability track base from 0.858 to 1.05. Level and Academy get closer to target, while Stars has a slightly lower share without removing earned Star values. The cost is ten fewer development Mythical tank deaths than 14d, so this trial is not recommended independently of the tank fix. The stronger variants do not have full attribution results.

## Brannus isolation

Same first-tank fixture and same 36 seeds per set. These swaps are counterfactual diagnosis, not candidate rules. All swaps use the same current arena runner.

| Max Mythical diagnostic | Development kills / 36 | Independent kills / 36 |
| --- | --- | --- |
| Baseline snapshots, both sides | 14 | 24 |
| 14d snapshots, both sides | 10 | 8 |
| 14d with old attackers | 4 | 5 |
| 14d with old enemy team | 31 | 34 |
| 14d with only old Brannus | 13 | 10 |
| 14d with old enemy backline | 25 | 28 |

Brannus received no new ranged Defense and only +252 starting HP (52,307 to 52,559). The backline reset recovered far more kills than reverting Brannus alone. Removing the new Mage protective flats alone only brought the independent count to 9/36 in the narrower gear trial, so that change cannot explain the collapse by itself. Keep existing earned mitigation and isolate the backline damage changes before tuning. Raw scratch evidence: brannus-reopen-results.jsonl and brannus-candidate-*.jsonl.

## Max Brannus follow-up screen

Vulmar's AP rose from 4,464 to 5,443 in the Max snapshot. Swapping only that AP field back recovered **20/36 development and 23/36 independent kills** at 14d. Swapping only Vulmar's HP, Armor/MR and Defense recovered **10/36 and 8/36**, the same death counts as 14d. This isolates the new damage pressure as the main contributor in this fixture. More fights end while Brannus is still alive because the attacking team dies earlier, even though Brannus himself gets little additional mitigation.

| Max Mythical candidate | Development kills / 36 | Independent kills / 36 | Role in review |
| --- | --- | --- | --- |
| Live baseline | 14 | 24 | Comparator |
| 14d | 10 | 8 | Fails independent death count |
| 19a / 19b | 26 / 28 | 27 / 26 | New Mage AP capped, stronger Resonance reduction |
| 19e / 19f | 27 / 27 | 29 / 28 | New Mage damage capped, late Resonance offense retained |
| 20a | 26 | 25 | 19f plus smaller Level and Academy increases |
| 20b | 23 | 20 | Larger Level and Academy increase; misses independent target |

These are the original paired Max Brannus seed sets, not the full tank guard. No runtime candidate is promoted from a single row. The five-stage matched timings, other tanks, roster gains, and mode limits are being rerun. Separately, the older 15b and 15c share experiments cost 18 and 19 development Mythical tank deaths relative to 14d (459 and 458 versus 477).

## Verification

This document does not approve the 14d balance or the unmerged Mythical patch. The original detailed gate and timing evidence is in hero-power-1514-candidate14d-validation.md.
