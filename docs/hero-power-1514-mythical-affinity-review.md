# Mythical affinity experiments · 10 December
Private, review-only experiments. No change to the gear branch, player-facing personal stats, class counters, or live affinity values is proposed here.
## Equal-power roster tests
Actual server line combat resolver, paired seeds across both spawn sides. Card power was matched before the personal edge was enabled, using the existing unit-card-power function. Fixture selection used a small separate pilot and rejected draw-heavy teams. The final sample and independent sample each contain 1,000 outcomes per roster and setting, split evenly by side.
The main reference stack is Konwu, Vulmar, Aureth, Hurne, Hollow. Three screened counter teams covered Ice vs Nature and Light/Dark retaliation. Two suited lineups each were tested for Hurne and Aureth. A theoretical counter does not guarantee a good matchup because front ordering, kits, and where attacks land all matter. Equal pre-bonus card power is not the same as equal pre-bonus win rate.
| Existing element multiplier | Tested stack win range, edge off → on | Independent stack win range, off → on | Personal edge lift, suited singles, paired | Recommendation |
| --- | --- | --- | --- | --- |
| ±20% | 44.80–46.60% → 49.80–50.90% | 44.75–47.00% → 49.80–51.30% | +0.40 to +1.50 pp | Keep. No approval for the personal edge yet. |
| ±25% | 45.80–47.50% → 50.20–52.15% | 44.60–49.90% → 51.30–53.70% | +0.10 to +1.20 pp | Do not adopt. |
| ±30% | 45.20–49.80% → 50.50–54.35% | 44.60–50.90% → 50.60–54.95% | +0.30 to +0.75 pp | Do not adopt. |

At live ±20%, a separate result with a stronger counter roster (Vael, Vireo, Zahri, Nox, Joss; 0.32% card-power mismatch) beats the blind stack with the edge on. Stack win rate was 39.45% off and 44.80% on, confirmed at 39.40% and 46.10% independently. That roster already had a material advantage before the personal edge. In the closer matches the tests did not show a robust stack loss across counter rosters.
Closest representative suited solo tests at ±20%: Hurne 47.25→48.05% (independent 46.60→47.80%); Aureth 49.20→50.70% (independent 46.85→48.65%). Hurne crossed 55% in another fixture (54.35→55.35%), but the independent on rate was 54.20% and the paired lift in the primary fixture was only +1.00 pp. These are not a repeatable ~5 pp benefit.
## Recommendation
Keep the existing ±20% affinity table and do not merge the exact personal Mythical edge yet. The 25% and 30% settings do not recover both thresholds, and change every enabled elemental match in the game. No new mechanic, same-side bonus, or stacking rule was tested. The 20% cases on exact personal values are in the scratch files mythical-affinity-nodraw.jsonl and mythical-affinity-mult.jsonl.
