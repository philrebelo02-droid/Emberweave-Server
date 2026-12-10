# 22a-flat Heroes balance review

This local review candidate replaces percentage-derived legacy Temper and item Resonance with independent fixed stat grants by quality, slot, and stat. An explicit catalog band handles specially authored item lines. Player, browser, and bot code read the same schedule. The previous carry-forward, base multiplier, and Temper/Resonance cross term are gone. Forge and gear use flat stat labels, including separate Temper and item Resonance amounts. Personal Mythical effects remain off.

The fixed rank schedule preserves the legacy rank grant at full Temper and is conservative for partially tempered items. Offline comparison of 92,752 item/stat/Temper/rank combinations found zero legacy grant losses. Authored item bases and prices are unchanged. All 61 live roster fixtures keep or exceed live card, Equipment, and Temper power.

## Konwu power share by Command (%)

| Command | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 30 | 26.85 | 37.40 | 0.00 | 1.80 | 12.58 | 2.49 | 16.84 | 0.21 | 1.81 |
| 50 | 26.23 | 38.18 | 1.22 | 3.23 | 10.51 | 2.68 | 14.08 | 1.19 | 2.69 |
| 80 | 22.65 | 27.68 | 5.23 | 14.61 | 7.61 | 6.95 | 8.98 | 3.88 | 2.42 |
| 100 | 21.64 | 23.55 | 8.57 | 15.00 | 6.81 | 9.56 | 7.47 | 4.50 | 2.89 |
| MAX | 20.58 | 20.56 | 14.90 | 13.79 | 7.21 | 8.69 | 6.52 | 4.09 | 3.64 |

## Encounter outcomes

Each row uses 36 seeds per tank and stage. Timings are paired on common kills. Kill counts use all seeds.

| Matrix | First-tank kills, live to flat | Worst paired delay | Max Brannus kills /36 |
| --- | --- | --- | --- |
| Development standard | 498 to 506 | +2.15%, Cmd50 Bloatus | 35 to 32 |
| Development Mythical stress | 479 to 491 | +7.93%, Cmd50 Brannus | 14 to 25 |
| Holdout standard | 499 to 509 | +1.37%, Cmd80 Grosk | 30 to 31 |
| Holdout Mythical stress | 497 to 500 | +18.22%, Cmd30 Brannus | 24 to 27 |

The holdout Mythical Cmd80 Brannus row is an exception to the kill-count guard, at 30 live, 27 original 22a, and 26 flat out of 36 (+14.11% paired delay versus live). The separate third seed block matches original 22a at both Cmd80 (33 live, 30 flat) and Max (19 live, 24 flat). All four matrix timeout counts are zero. The authored raid cap was reached by the same 20 sampled cases as on live. Campaign, Vault and mine thresholds are unchanged, and the Cmd100 Tower guidance is still 37 versus live 36. The unchanged local Vault suite passed 82 checks, including Asterion at Vault 95. The dedicated Hero Power suite passed 24 checks. No deployment is implied.

Scratch evidence is in results-22a-flat, followup-22a-flat-full-guard.json, and confirm-22a-flat.jsonl. The original 22a comparison remains in hero-power-1514-candidate22a.md.
