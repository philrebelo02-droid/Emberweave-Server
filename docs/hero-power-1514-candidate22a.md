# Candidate 22a · review-only Heroes balance

22a is the recommended review candidate. It caps only the new late Mage gear bonus, moves Level and Academy toward their Max shares, and preserves Asterion’s existing fight and enrage behavior. It is not authorized for deployment. The separate personal Mythical edge was not merged.

## Progression shares

Konwu’s exact 512-subset attribution at each stage, with base power excluded. All 61 roster fixtures preserve live-version total card power, Equipment marginal power, and Temper marginal power. Some gains proposed in unshipped 14d were reduced. No player-owned legacy item values or authored item definitions were changed.

| Command | Glyphs | Talents | Prayer | Equipment | Level | Stars | Skills | Academy | Journal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 | 26.85 | 37.4 | 0.0 | 1.79 | 12.59 | 2.5 | 16.84 | 0.22 | 1.82 |
| 50 | 26.25 | 38.21 | 1.22 | 3.15 | 10.51 | 2.69 | 14.09 | 1.19 | 2.69 |
| 80 | 22.67 | 27.7 | 5.23 | 14.54 | 7.61 | 6.95 | 8.99 | 3.88 | 2.42 |
| 100 | 21.64 | 23.55 | 8.57 | 15.0 | 6.81 | 9.56 | 7.47 | 4.5 | 2.89 |
| MAX | 20.58 | 20.56 | 14.9 | 13.79 | 7.21 | 8.69 | 6.52 | 4.09 | 3.64 |
| Max target | 21 | 21 | 14 | 14 | 8 | 7 | 6 | 5 | 4 |

## Tank outcomes

Each matrix row contains 15 tank fixtures at five stages, 36 seeds each. Timing is conditional on both versions killing the tank on the same seed. Kill counts include all outcomes. The original holdout was consulted during tuning, so a fresh confirmation used a third untouched seed block.

| Matrix | Worst matched time change | First-tank kills overall | Max Brannus /36 | Cmd80 Brannus /36 |
| --- | --- | --- | --- | --- |
| Development standard | +4.58% (30 grosk, 36 pairs) | 498 → 506 | 35 → 32 | 33 → 34 |
| Development Mythical | +6.50% (100 brannus, 17 pairs) | 479 → 493 | 14 → 25 | 29 → 29 |
| Original holdout standard | +15.14% (80 grosk, 30 pairs) | 499 → 509 | 30 → 31 | 35 → 35 |
| Original holdout Mythical | +17.09% (80 brannus, 25 pairs) | 497 → 497 | 24 → 27 | 30 → 27 |

Fresh, untouched Brannus block: Cmd80 **33 → 30 of 36** (+11.15%, 29 matched deaths). Max **19 → 24 of 36** (−30.01%, 15 matched deaths). Cmd80 had three fewer kills in each validation block, so do not characterize every matchup as unchanged. The comparable original Max holdout moved from 8/36 under 14d to 27/36 under 22a.

## Vault and other modes

Campaign, Vault and Arena added no timeouts in the sampled matrix. The 20 raid samples per comparison kept the same authored 90-second limit. The shared mine guidance and authored Campaign and Vault thresholds did not move. Cmd100 Tower guidance went 36→37.

Asterion at Vault 95: for eight matched authored-health seeds, live and 22a both won 7/8 and the ward fired 8/8. In the unchanged fixed-seed double-health check, 22a reached the ward and won. Across all eight doubled-health stress seeds (not authored gameplay), 22a won 4/8 versus live 1/8 and reached the ward 7/8 versus live 8/8. The separate registered enrage test uses its original fixture, seed and boss rules. No browser or deployment validation is implied.

## Implemented balance rules

On top of the established 14d baseline, only new late Temper offense is scaled by role: Tank .20, Assassin .25, Support .50, Mage .05, and Marksman 1.00. Mage protective Defense is .25 times the quality-weighted Temper amount, new Mage protective HP is zero, and Marksman protection and late Resonance are unchanged. Level-derived Attack growth is ×1.24 for Attack and Hybrid heroes with standard growth, excluding custom-growth heroes and monsters. Hybrid AP, Magic and Healer growth are unchanged. Academy Attack base is .92 and Ability remains .858.

Private Mythical tests remain separate. Keep existing ±20% affinities and class counters, and hold the personal-effect patch. See hero-power-1514-mythical-affinity-review.md. Scratch evidence: results-22a, followup-22a-full-guard.json, confirm-22a-{baseline,22a}.jsonl, asterion-paired-22a.jsonl, and the 22a flat item and Resonance CSVs.
