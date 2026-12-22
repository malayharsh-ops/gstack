# Content Engine: root cause analysis and the plan to reach 90

Date: 22 Dec 2026. Scope: the Claude app in `app/` and its research worker. Companion to `BUILD_PLAN.md`.

## 1. Summary

- The engine scores **83 of 100** on its own efficacy measure, and **78** with its self-marking line taken out.
- An independent blind reading puts the five finished drafts at **71 of 100** on average. No asset reaches 90 today. The range is 65 to 75.
- Seven root causes explain almost all of the gap. The largest is sourcing: the engine cites only what it holds, and it holds little on the subject of any one piece.
- The remedy for sourcing is already built (research for each piece) but has never been measured or run on a real piece. That is the first thing to do.
- Nine work items, in four phases, take the overall score to a projected 92 and each asset to a projected 90 or above. The projections are estimates until re-measured.
- One line (share of spend that is first-time work) should not be forced to 90. Section 6 explains why and what it would cost.

## 2. How the scores are known

| Kind | Meaning |
|---|---|
| Measured | Counted from logged runs or test suites. Source: `BUILD_PLAN.md` sections 18 to 20. |
| Blind reading | A model editor scored each draft on the team's twelve checklist lines, twice, order swapped. One run per asset; two readings of one draft differed by up to 7.5 points. |
| Assessed | My judgement from the evidence listed, where nothing was measured. Treat as plus or minus 10. |

No human editor has scored anything yet. Until the 12 editor verdicts exist, every quality figure here is a model's opinion.

## 3. Scores as they stand

### 3.1 Each asset type

| Asset type | Engine's own final score | Blind reading (independent) | Gap to 90 | Weakest point found |
|---|---|---|---|---|
| Blog (SEO, student reader) | 81 | 74.6 | 15.4 | No reference list at all; program facts with no source |
| Resource-hub guide | 81 | 73.3 | 16.7 | Sourcing 3 of 10; program woven in less well than the old draft |
| ADG framework explainer | 83 | 69.6 | 20.4 | Thin sourcing; items a person must confirm; newer framework document not supplied |
| Cyber Brief newsletter | 80 | 65.0 | 25.0 | Sections with no input carry a standing line; advisories filed under breaches |
| Post-launch social pack | 81 | 74.2 | 15.8 | Depends on the quality of the source blog; nothing checks the pack against it line by line |
| **Mean** | 81 | **71.3** | 18.7 | |

The engine marks its own work 6 to 15 points higher than the blind reader does. That difference is itself a gap (root cause 3).

### 3.2 Each quality line of the blind reading (0 to 10, new drafts)

| Line | Score | As percent | At or above 90? |
|---|---|---|---|
| Search intent held | 8.3 | 83 | No |
| Right reader | 8.0 | 80 | No |
| Opening | 8.0 | 80 | No |
| Clarity | 7.7 | 77 | No |
| Useful | 7.5 | 75 | No |
| Keywords | 7.4 | 74 | No |
| Structure | 7.4 | 74 | No |
| Voice | 7.4 | 74 | No |
| Accuracy | 7.1 | 71 | No |
| Complete, finished text | 6.8 | 68 | No |
| Program woven in | 6.5 | 65 | No |
| **Sourcing** | **3.5** | **35** | No |

### 3.3 Each line of the efficacy score

| Line | Score | As percent | Kind |
|---|---|---|---|
| A. Finishes the run | 15 of 15 | 100 | Measured |
| B. Clears the pass mark on its own | 20 of 20 | 100 | Measured, but the engine marks itself |
| C. Blind reading | 10.7 of 15 | 71 | Blind reading |
| D. Team review points held | 16 of 20 | 80 | Hand audit of 35 points |
| E. Facts and sources | 6.7 of 10 | 67 | Measured and judged |
| F. Spend that is first-time work | 5 of 10 | 50 | Measured |
| G. Faults left for a person | 9.2 of 10 | 92 | Measured |
| **Total** | **83** | 83 | |

### 3.4 Each capability against the goals

| # | Capability | Score | Kind | Basis |
|---|---|---|---|---|
| 1 | Independent of the earlier stack | 100 | Measured | No page, connector or build step touches it; clean build from the package |
| 2 | Same application in Claude | 90 | Assessed | All pages load without errors; 252 tests; no real piece run in the live app yet |
| 3 | Knowledge, feedback and data migrated | 85 | Assessed | 366 documents live; 34 of 35 review points addressed in code; one framework document missing; past pieces not carried over by choice |
| 4 | AI on the Claude login, no keys | 85 | Assessed | Built and seen working in the viewer check; the live permission prompt and a real reply not yet seen |
| 5 | Private first, team later | 60 | Assessed | Private today; sharing rules understood; no second person has used it |
| 6 | Current knowledge | 65 | Measured | 6 of 9 feeds work (67%); 88 briefs in 3 scans; subject coverage for a given piece was 0, 0 and 1 item |
| 7 | Competitor firewall | 90 | Assessed | Filters in, scrubs out, no override, tests; one fixed list that needs upkeep |
| 8 | Scale, cost, accuracy | 75 | Measured | Cost down 58%, time down 52%; half the spend is still rework; a run needs the app open |
| 9 | AI search readiness | 55 | Assessed | Structure checks on each piece; no citation tracking; no measurement of AI answer inclusion |
| 10 | Infographics, at most three | 85 | Assessed | Limit enforced; drawn in the app; no reader or editor rating of the pictures |
| 11 | Usable on a phone | 70 | Assessed | Should open in the Claude mobile app; never tested on a device by me |
| 12 | Ready to sell as a service | 35 | Assessed | No live piece, no editor calibration, no sign-off, single owner |
| | **Mean** | **75** | | |

## 4. Root causes

Each gap above traces to one or more of these seven.

| # | Root cause | Why it exists | Evidence | What it holds down |
|---|---|---|---|---|
| RC1 | **The engine has little to cite on the subject of a piece.** | The library is filled by a news scan, which collects what is recent, not what a given title needs. The app page cannot browse. | Library offered 0, 0 and 1 item for three long pieces. Sourcing 3.5 of 10. The blog has no reference list. | Sourcing, accuracy, usefulness, line E, line C, every long asset |
| RC2 | **The fix for RC1 is built but unproven.** | Research for each piece was finished after the measurement. Nobody has run a real piece or re-measured. | `BUILD_PLAN.md` 19.7 items 1 and 2 are still open. | Everything RC1 holds down; capabilities 2, 4 and 6 |
| RC3 | **The pass mark is not calibrated to an editor.** | The mark of 80 was set by judgement. The reviewers are the same model family as the writer. No editor verdicts exist to correct them. | Engine gives 80 to 83; blind reader gives 65 to 75. 0 of 12 verdicts recorded. | A piece "passes" at 71. Line B is overstated. Capability 12 |
| RC4 | **Inputs only a person or the business can give are missing.** | Product data holds no page addresses. Authors and reviewers are not named. The newer framework document and the month's newsletter items were never supplied. | 2 to 4 open items on every long piece. Program line 6.5 of 10. Newsletter 65. | Program, completeness, newsletter, ADG explainer, line D |
| RC5 | **Six known draft faults have no check.** | They surfaced in the final blind reading, after the last build. | Orphan citation suffix; heading that does not match its text; FAQ answer that contradicts the body; a point answered twice; advisories filed under breaches; standing filler lines. | Structure, completeness, accuracy, clarity |
| RC6 | **First drafts need repair.** | Weak evidence in means weak draft out, so the repair and revision steps do work the draft should have done. Two reviewers read every pass. | 50% of spend is repairs, revisions and repeat reviews. Revision alone is 23% of cost. | Line F, cost per piece, capability 8 |
| RC7 | **Nothing has been used for real.** | The owner's first click, a teammate's first use, a phone, and AI answer tracking are all still ahead. A run lives in the open app. Three feeds have failed three scans running. | Open items in `BUILD_PLAN.md` 20.5 and 20.8. | Capabilities 5, 6, 9, 11, 12 |

## 5. The plan

### 5.1 Work items

Effort is shown as a human team and as Claude Code working with you.

| # | Work item | Root cause | What done looks like | Human team | With Claude Code | Who |
|---|---|---|---|---|---|---|
| W1 | Run one real piece through the live app with "Find sources first", then re-measure the three cited formats and the blind reading | RC1, RC2 | New figures for lines C and E; sourcing line re-scored | 3 days | 3 hours, spends plan usage | You click; Claude Code measures |
| W2 | Make research the default for long pieces, with a minimum of primary sources per planned section, and a block when a section has none | RC1 | No long piece drafts with an empty evidence list unless the person chooses to | 1 week | 1 hour | Claude Code |
| W3 | Seed a standing reference shelf: for each of the 21 products and the main frameworks, verified passages from primary sources | RC1 | Every product and framework has at least 3 checked passages in the library | 1 week | 3 hours | Claude Code; you approve the source list |
| W4 | Add page addresses to the product data; name authors and reviewers; supply the newer framework document | RC4 | Open items for a person fall from 2 to 4 per piece to 0 or 1 | 2 days | 30 minutes after the inputs arrive | You supply; Claude Code loads |
| W5 | Newsletter intake form: one box per section for the month's own items; an empty section is left out, not filled; advisories and breaches told apart in code | RC4, RC5 | No standing lines; format template complete, including ad blocks and the banner section | 1 week | 1 hour | Claude Code |
| W6 | Six new automatic checks: citation pairs, heading against text, FAQ against body, repeated answers, program placement, social pack against its source | RC5 | Each fault has a test and is repaired before a reviewer is paid | 1 week | 2 hours | Claude Code |
| W7 | Record 12 or more editor verdicts in the app, then run the calibration and raise the pass mark to what an editor would publish | RC3 | Engine score and editor verdict agree within 5 points; pass mark set from data | 2 weeks elapsed | 30 minutes after the verdicts | Editors; Claude Code calibrates |
| W8 | Cut rework: skip the second reviewer when the automatic checks and first reviewer are clean; reuse the cached evidence on revision | RC6 | First-time share of spend rises from 50% to about 70% | 1 week | 2 hours | Claude Code |
| W9 | Use it for real: fix or drop the three failing feeds; share with one teammate; open it on a phone; start a monthly check of whether AI assistants cite the published pieces; let the scheduled scan also clear waiting research requests | RC7 | Each of the five has a recorded result | 2 weeks | 4 hours plus your decisions | You decide; Claude Code does |

### 5.2 Order

| Phase | Items | Why first | Gate to the next phase |
|---|---|---|---|
| 1. Prove the sourcing fix | W1 | It tells us how much of the gap the built remedy closes. Every later estimate depends on it. | Sourcing line re-measured |
| 2. Close what the engine can close alone | W2, W3, W6, W5 | No waiting on anyone | All tests pass; blind reading re-run |
| 3. Close what needs people | W4, W7 | Needs your inputs and the editors' time | 12 verdicts recorded; pass mark recalibrated |
| 4. Efficiency and real use | W8, W9 | Cheaper once drafts are better; real use needs a product worth sharing | Final re-measure of the full score |

### 5.3 Projected effect, by asset

These are estimates from which checklist lines each item moves. They are not measurements.

| Asset type | Today | After phase 1 and 2 | After phase 3 | Main movers |
|---|---|---|---|---|
| Blog | 74.6 | 86 | 91 | W1, W2, W3 (sourcing), W4 (program link), W6 |
| Resource-hub guide | 73.3 | 85 | 91 | W1, W2, W3, W6, W4 |
| ADG framework explainer | 69.6 | 83 | 90 | W3, W4 (framework document), W1, W6 |
| Cyber Brief newsletter | 65.0 | 82 | 90 | W5 above all, then W6, W4 |
| Post-launch social pack | 74.2 | 86 | 90 | W6 (check against source), better source blogs |

### 5.4 Projected effect, by efficacy line

| Line | Today | Target | How |
|---|---|---|---|
| A. Finishes the run | 15 | 15 | Hold |
| B. Clears the pass mark | 20 | 20, against a stricter mark | W7 makes this line honest |
| C. Blind reading | 10.7 | 13.5 | W1, W2, W3, W5, W6 |
| D. Team review points held | 16 | 18.5 | W4, W5, W6 |
| E. Facts and sources | 6.7 | 9.2 | W1, W2, W3 |
| F. First-time share of spend | 5 | 7 | W8 |
| G. Faults left for a person | 9.2 | 9.6 | W4 |
| **Total** | **83** | **92.8** | |

### 5.5 Projected effect, by capability

| Capability | Today | Target | Items |
|---|---|---|---|
| Same application in Claude | 90 | 95 | W1 |
| Knowledge, feedback and data | 85 | 93 | W3, W4 |
| AI on the Claude login | 85 | 95 | W1 |
| Private first, team later | 60 | 90 | W9 |
| Current knowledge | 65 | 90 | W2, W3, W9 |
| Competitor firewall | 90 | 92 | Quarterly review of the list |
| Scale, cost, accuracy | 75 | 90 | W8, W6, a background worker if unattended batches are wanted |
| AI search readiness | 55 | 80, then 90 once three months of citation data exist | W9 |
| Infographics | 85 | 90 | Add the pictures to the editor verdict form in W7 |
| Usable on a phone | 70 | 90 | W9 |
| Ready to sell as a service | 35 | 70 | W1, W7, W9; sign-off, multi-tenant setup and support are business decisions outside this plan |

## 6. Where 90 should not be forced

- **Line F, first-time share of spend.** Reaching 90% would mean almost no repair or second review. The two reviewers are what catch faults before an editor sees them. I recommend a target of 70%, and the overall score still clears 90 without it.
- **AI search readiness.** Inclusion in AI answers cannot be promised or engineered directly. The score can reach 90 only as a measure of what we control and track, not of outcomes.
- **Ready to sell.** The product can reach 90 on quality. Selling it needs company sign-off, separate data per customer and a support model. Those are decisions, not engineering gaps.

## 7. Risks to this plan

| Risk | Effect | Mitigation |
|---|---|---|
| Research for each piece closes less of the sourcing gap than projected | Assets stall in the low 80s | Phase 1 measures this before anything else is built; W3 is the fallback |
| The blind reader is the same model family as the writer and cannot verify a citation | Scores flatter or mislead | W7: editor verdicts replace it as the yardstick |
| Editors do not record verdicts | The pass mark stays uncalibrated | Keep the form to one minute per piece; 12 is the minimum |
| Some primary-source sites refuse automated readers | Research returns less | The person pastes the link and passage; no workaround is attempted |
| One run per asset is a small sample | A few points of noise either way | Re-measure each asset three times at the final gate |

## 8. What I need from you

1. A go-ahead to spend plan usage on the phase 1 measurement.
2. Page addresses for the 21 products, the names of authors and reviewers, and the newer framework document.
3. Editors who will record 12 verdicts.
4. A decision on the three failing feeds: new addresses, or remove them.
5. The name of the first teammate to share with.
