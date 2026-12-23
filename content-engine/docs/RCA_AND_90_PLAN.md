# Content Engine: capability assessment, root causes and the plan to reach 90

Date: 22 Dec 2026. Scope: the agents, frameworks and processes of the Claude app in `app/` and its research worker. This replaces the earlier version of this file, which scored past pieces. Nothing here grades a produced asset; measurements of past runs are used only as evidence about the machinery that made them.

## 1. Summary

| Layer | Parts scored | Mean today | At 90 or above | Lowest |
|---|---|---|---|---|
| Agents | 14 | 66 | 0 | Evidence and research agent, 45 |
| Frameworks | 10 | 74 | 1 | Scoring rubric and pass mark, 55 |
| Processes | 9 | 68 | 1 | Calibration and editor feedback, 30 |
| **All 33 parts** | | **69** | **2** | |

- Six root causes explain the gaps. The two largest: the agents have little evidence to work from, and nothing ties the reviewers' judgement to a human editor.
- Ten work items in four phases take every part to a projected 90 or above, with three stated exceptions (section 7).
- Projections are estimates until re-measured.

## 2. How each part is scored

Each part gets a score out of 100 from four questions, 25 points each.

| Question | What earns the points |
|---|---|
| Design | Does it do the right job, with a clear input and output? |
| Enforcement | Is its output held to a standard by code, or only by instructions? |
| Evidence | Has its effect been measured, and does the measurement look good? |
| Proof in use | Has it run for real, in the live app, with real inputs? |

Evidence used: the measured runs and blind reading in `BUILD_PLAN.md` sections 18 to 20, the audit of the team's 35 review points (16 fully held by code, 12 mostly, 6 by instruction only, 1 not addressed), the test suites (252 app tests, 104 engine tests), and the three scheduled scans. The scores are my assessment from that evidence, not a measurement. Treat each as plus or minus 10. No human editor has rated any part yet.

## 3. Agents

| # | Agent | What it does | Score | Evidence | Main gap |
|---|---|---|---|---|---|
| A1 | Strategist | Turns the brief into a plan contract: reader question, headline, sections and what each must prove, FAQ, program placement | 82 | Plan validated and repaired in code; intent line 8.3 of 10, structure 7.4, keywords 7.4; 5% of spend | Plans sections without knowing whether evidence exists for them |
| A2 | Evidence and research agent | Builds the list of claims, each tied to a source | 45 | Sourcing line 3.5 of 10; library offered 0, 0 and 1 item for three long pieces | Almost nothing to work from; the remedy is built but unproven |
| A3 | Writer (Content Engine) | Drafts from the contract and the evidence list; never cites from memory or writes a placeholder | 72 | Clarity 7.7, voice 7.4, finished text 6.8; first drafts scored 58 to 74 before repair; drafting plus revision is 43% of spend | First drafts need repair; six known faults recur |
| A4 | Automatic checks (the former brand, search and attribution reviewer seats) | Brand, competitor, search, contract, evidence, code and format checks in code, with one repair call | 82 | 64 tests on the gates; faults left for a person fell to near zero | Six fault types have no check yet |
| A5 | Editorial Checklist reviewer | Scores the draft on the team's checklist | 60 | Gives 80 to 83 to drafts an independent reader put at 65 to 75 | Over-scores; same model family as the writer; not calibrated |
| A6 | Red Team reviewer | Attacks the draft for errors and weak claims | 62 | 20% of spend; missed a heading that did not match its text and an FAQ that contradicted the body | Cannot verify a citation; findings not tracked against editor verdicts |
| A7 | Plain-language Editor | Fits the text to the reader's level | 72 | Reader line 8.0; "jargon left unexplained" held by instruction only | Jargon is a warning, not a check |
| A8 | Persona Engine | Supplies the reader profile for each piece | 65 | 11 personas live; "better personas" and "mixed persona in one piece" held by instruction only | Personas are static; no check that one piece holds one reader |
| A9 | Visual Director | Plans and draws up to three infographics per piece | 65 | Limit enforced in code; drawn in the app | Never rated by a reader or editor; no accuracy check of figures in a picture against the evidence |
| A10 | Distributor and Repurposer | Writes social packs, carousel copy and newsletter versions from a source piece | 75 | Counted limits enforced; 2 calls per pack | Nothing checks each line of a pack against its source |
| A11 | Feedback Loop | Turns editor feedback into proposed rules; approved rules feed the next run | 55 | 6 approved rules live | 0 editor verdicts recorded, so the loop has not turned in the new app |
| A12 | Knowledge Base agent | Finds library passages on the subject of a piece | 55 | Keyword search works; off-subject items now left out | The library it searches is a news archive, not a reference shelf |
| A13 | Research scan worker | Reads the feeds twice a week and stores briefs | 68 | 3 scans, 88 briefs, no repeats; 6 of 9 feeds work | 3 feeds have failed three times running; collects what is recent, not what is needed |
| A14 | Piece research worker | Finds primary sources for one title and keeps only passages found word for word on the page | 65 | Proven end to end in a test run with three publishers; 3 allowed sites refuse or need a script | Never run from the live app on a real piece; needs a Claude Code session to be awake |

Not scored: the Analytics agent. It has no measurement of any kind, so any number would be a guess.

## 4. Frameworks

| # | Framework | What it governs | Score | Evidence | Main gap |
|---|---|---|---|---|---|
| F1 | Reader profile | Word range, technical depth, code allowance and FAQ count, fixed before writing | 80 | Code caps enforced as blockers; reading grade measured | "Too technical" and "pitched above the persona" still partly judged |
| F2 | Plan contract | The plan as data that code can hold a draft to | 85 | Validated and repaired before drafting; missing planned section is a blocker | No link between a planned section and the evidence for it |
| F3 | Evidence framework | Only four places a source may come from; every claim tied to a source that states it | 70 | Figure with no source, link outside the evidence and wrong publisher are all blockers | Sound rules, empty shelf: enforcement works but there is little to enforce on |
| F4 | Scoring rubric and pass mark | What "passed" means | 55 | Pass mark of 80 set by judgement; reviewers run 6 to 15 points above an independent reader | Not calibrated to any editor |
| F5 | Competitor firewall | Never name, cite or link another training or certification provider | 90 | Filters sources in, scrubs drafts out, no override, tested | A fixed list that needs periodic review |
| F6 | Brand and style framework | Style guide, tone of voice, banner rules applied to every piece | 80 | Brand checks in code; voice line 7.4 | Voice is judged, not counted; "lower the AI-content score" held by instruction only |
| F7 | Search and AI-answer framework | Answer-first structure, FAQ form, schema, keyword fit | 68 | Structure checks in code; keyword and heading alignment mostly held | No tracking of whether AI assistants cite the output; suggestions still offer broad head terms |
| F8 | Format rules | Counted limits and section orders per format | 78 | Counted in code; 15 newsletter sections fixed | Newsletter template statement incomplete; empty sections filled with a standing line |
| F9 | Learning framework | Feedback to proposed rule to approved rule to prompt | 60 | Rule ids travel with each call | No verdict data; no measure of whether a rule improved anything |
| F10 | Efficacy measure | The seven-line score out of 100 and the blind reading | 75 | Weights fixed before results; recomputed by script | One run per case; the reader is a model; one line is the engine marking itself |

## 5. Processes

| # | Process | Score | Evidence | Main gap |
|---|---|---|---|---|
| P1 | Run loop: plan, evidence, draft, checks, review, revise | 85 | 40 tests on the runner; 5 of 5 measured runs finished | Not yet run on a real piece in the live app |
| P2 | Run state: stop, resume, pause on a usage limit | 80 | Every stage saved; a cut-off run carries on when the app opens | Needs the app open; nothing runs in the background |
| P3 | Revision loop: at most three passes, line edits when close | 68 | Half of spend is repairs, revisions and repeat reviews | Second reviewer reads every pass whether needed or not |
| P4 | Hand-over of people's work: byline, sign-off, page link | 70 | Listed for a person; approval locked until supplied | 2 to 4 items on every long piece because the inputs are missing from the data |
| P5 | Knowledge refresh: twice-weekly scan | 68 | Ran on schedule three times | 3 of 9 feeds failing; does not clear waiting research requests |
| P6 | Research on request for one piece | 62 | Works end to end in test | Waits for a Claude Code session; unproven live |
| P7 | Calibration and editor feedback | 30 | The script and the form exist | 0 of the 12 verdicts needed |
| P8 | Build, test and release | 92 | 252 and 104 tests; clean rebuild from the package matches the live files byte for byte | None material |
| P9 | Team use: sharing, phone, second person | 55 | Private and working for the owner | No teammate, no phone test, no real piece |

## 6. Root causes

| # | Root cause | Why it exists | Parts it holds down |
|---|---|---|---|
| RC1 | **The agents have little evidence to work from.** | The library is filled by a news scan, which collects what is recent, not what a title needs. The app page cannot browse. | A2, A3, A12, A13, F3, P5 |
| RC2 | **The remedy for RC1 is built but unproven.** | Research for each piece was finished after the last measurement. No real piece has been run. | A14, P6, P1, P9 |
| RC3 | **Nothing ties the reviewers to a human editor.** | The pass mark was set by judgement, the reviewers share a model family with the writer, and no verdicts exist. | A5, A6, A11, F4, F9, F10, P7 |
| RC4 | **Several standards are instructions, not checks.** | Seven review points are held by instruction only or not at all, and six fault types found in the last reading have no check. | A3, A4, A7, A8, A9, A10, F1, F6, F8 |
| RC5 | **Inputs the engine will not invent are missing from the data.** | No page addresses in product data, no named authors or reviewers, the newer framework document and the month's newsletter items never supplied. | A8, F8, P4 |
| RC6 | **The process spends on rework and waits on an open window.** | Weak evidence in means repair later; two reviewers read every pass; a run lives in the app, research waits for a session. | A3, A6, P2, P3, P6 |

## 7. The plan

### 7.1 Work items

Effort is shown for a human team and for Claude Code working with you.

| # | Work item | Root cause | Done when | Human team | With Claude Code | Who |
|---|---|---|---|---|---|---|
| W1 | Run one real piece through the live app with "Find sources first", then re-measure | RC2 | Evidence agent, piece research worker and run loop each have a live result | 3 days | 3 hours, spends plan usage | You click; Claude Code measures |
| W2 | Evidence-aware planning: the Strategist sees what evidence exists, research is the default for long pieces, and a section with no source is flagged before drafting | RC1 | No long piece drafts on an empty evidence list unless the person chooses to | 1 week | 2 hours | Claude Code |
| W3 | Reference shelf: verified passages from primary sources for each of the 21 products and the main frameworks; fix or drop the three failing feeds | RC1 | Every product and framework has at least 3 checked passages; 9 of 9 or 6 of 6 feeds working | 1 week | 3 hours | Claude Code; you approve the sources |
| W4 | Twelve new automatic checks: the six known faults, plus jargon, one reader per piece, figures in pictures against evidence, social pack against its source, citation pairs, program placement | RC4 | Each has a test and repairs before a reviewer is paid | 2 weeks | 3 hours | Claude Code |
| W5 | Reviewer calibration: record 12 or more editor verdicts, set the pass mark from them, and give the reviewers the editors' scored examples as anchors | RC3 | Reviewer and editor agree within 5 points | 2 weeks elapsed | 1 hour after the verdicts | Editors; Claude Code |
| W6 | Independent second reader: the Red Team is given the opened source pages so it can verify citations, and its findings are logged against editor verdicts | RC3 | Red Team catches a planted wrong citation in tests | 1 week | 2 hours | Claude Code |
| W7 | Close the learning loop: each approved rule records the fault rate before and after it; rules that do not help are retired | RC3 | Every live rule shows its effect | 1 week | 2 hours | Claude Code |
| W8 | Supply the missing inputs: page addresses, authors and reviewers, newer framework document; newsletter intake with one box per section, empty sections left out; persona refresh from the persona builder | RC5 | Items left for a person fall to 0 or 1 per piece | 1 week | 1 hour after the inputs | You supply; Claude Code loads |
| W9 | Cut rework and waiting: skip the second reviewer on a clean pass, reuse evidence on revision, let the scheduled scan clear waiting research requests | RC6 | First-time share of spend near 70%; no request waits past the next scan | 1 week | 2 hours | Claude Code; you approve the schedule change |
| W10 | Real use: share with one teammate, open on a phone, start a monthly check of whether AI assistants cite published pieces, have editors rate the infographics | RC2, RC3 | Each has a recorded result | 2 weeks | 3 hours plus your decisions | You decide; Claude Code does |

### 7.2 Order

| Phase | Items | Why here | Gate |
|---|---|---|---|
| 1. Prove what is built | W1 | Every later estimate depends on how much the built research closes | Live result recorded |
| 2. What the engine can fix alone | W2, W3, W4, W6 | No waiting on anyone | All tests pass; re-measure |
| 3. What needs people | W5, W7, W8 | Needs editors and your inputs | 12 verdicts; pass mark recalibrated |
| 4. Efficiency and real use | W9, W10 | Cheaper and safer once quality is up | Final re-measure of all 33 parts |

### 7.3 Projected score for each part

| Part | Today | Target | Items |
|---|---|---|---|
| A1 Strategist | 82 | 92 | W2 |
| A2 Evidence and research agent | 45 | 90 | W1, W2, W3 |
| A3 Writer | 72 | 90 | W2, W3, W4 |
| A4 Automatic checks | 82 | 94 | W4 |
| A5 Editorial Checklist reviewer | 60 | 90 | W5 |
| A6 Red Team reviewer | 62 | 90 | W6, W5 |
| A7 Plain-language Editor | 72 | 90 | W4 |
| A8 Persona Engine | 65 | 90 | W8, W4 |
| A9 Visual Director | 65 | 88 | W4, W10 |
| A10 Distributor and Repurposer | 75 | 92 | W4 |
| A11 Feedback Loop | 55 | 90 | W5, W7 |
| A12 Knowledge Base agent | 55 | 90 | W3 |
| A13 Research scan worker | 68 | 90 | W3, W9 |
| A14 Piece research worker | 65 | 90 | W1, W9 |
| F1 Reader profile | 80 | 92 | W4 |
| F2 Plan contract | 85 | 94 | W2 |
| F3 Evidence framework | 70 | 92 | W2, W3 |
| F4 Scoring rubric and pass mark | 55 | 90 | W5 |
| F5 Competitor firewall | 90 | 92 | Quarterly list review |
| F6 Brand and style framework | 80 | 90 | W4, W5 |
| F7 Search and AI-answer framework | 68 | 85 | W10, W4 |
| F8 Format rules | 78 | 92 | W8, W4 |
| F9 Learning framework | 60 | 90 | W7, W5 |
| F10 Efficacy measure | 75 | 90 | W5, three runs per case |
| P1 Run loop | 85 | 95 | W1 |
| P2 Run state | 80 | 90 | W9 |
| P3 Revision loop | 68 | 85 | W9 |
| P4 Hand-over of people's work | 70 | 92 | W8 |
| P5 Knowledge refresh | 68 | 90 | W3, W9 |
| P6 Research on request | 62 | 90 | W1, W9 |
| P7 Calibration and editor feedback | 30 | 90 | W5, W7 |
| P8 Build, test and release | 92 | 94 | Hold |
| P9 Team use | 55 | 90 | W10 |
| **Mean of all 33** | **69** | **91** | |

### 7.4 Three parts I would not force to 90

- **F7, search and AI-answer framework (target 85).** Whether an AI assistant cites a piece cannot be engineered or promised. The score reaches 90 only after about three months of tracking data.
- **P3, revision loop (target 85).** Getting higher means dropping the second reviewer almost always, which trades away the fault-catching that protects the other scores.
- **A9, Visual Director (target 88).** Picture quality is a matter of taste until editors have rated enough of them to set a standard.

## 8. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| The built research closes less of the evidence gap than expected | A2, A3 and F3 stall in the low 80s | Phase 1 measures it first; W3 is the fallback |
| Editors do not record verdicts | Six parts tied to RC3 cannot reach 90 | A one-minute form; 12 is the minimum |
| Some primary-source sites refuse automated readers | Less evidence found | The person pastes the link and passage; no workaround is attempted |
| These scores are an assessment, not a measurement | Any part could be 10 points off | Phase 4 re-scores all 33 parts with data from phases 1 to 3 |

## 9. What I need from you

1. A go-ahead to spend plan usage on phase 1.
2. Page addresses for the 21 products, author and reviewer names, and the newer framework document.
3. Editors who will record 12 verdicts and rate the infographics.
4. A decision on the three failing feeds, and approval to let the scheduled scan clear waiting research requests.
5. The name of the first teammate to share with.

## 10. Decisions recorded on 22 Dec 2026

| Root cause | Decision | State |
|---|---|---|
| RC1 evidence | Benchmark on the site's own best pages (analytics), top ranking pages per keyword, standards bodies, vendor research and academic or labor data. Other training providers stay excluded | Analytics connected; first benchmark set made; product list read from the sitemap (`docs/PRODUCT_PAGES.md`) |
| RC2 cadence | The twice-weekly run also clears waiting research for single pieces, refreshes the reference shelf and the benchmarks, and writes a weekly learning note | Scheduled run now clears waiting requests and reads the sitemap; shelf, benchmark refresh and note to build |
| RC3 editor tie | One tap verdict, highlight and tag, learning from edits without a form, and a weekly rule approval screen. Editor names are placeholders | To build |
| RC4 checks in code | Count it, do not ask it. Check every claim to its source. One reader, one plan. Fail early, repair once | Approved; to build |
| RC5 inputs | Product pages from the sitemap. Editor and reviewer names as placeholders | Done from a saved copy; the live sitemap answers HTTP 403 to automated readers |
| RC6 speed and cost | One strong draft and one review. Research once, reuse always. Line edits, not rewrites. Runs finish without the window | Approved; to build |

Build order chosen: evidence and speed first, in parallel.

## 11. Built on 22 Dec 2026

State of each approved change. "Built" means in the app, covered by tests (271 pass) and live in the private app. None of it has yet been run on a real piece, so the scores in sections 3 to 5 are unchanged until that happens.

| Change | State | Where |
|---|---|---|
| Call to action links to the program page from the sitemap | Built | `app/src/claude/product-pages.ts`, `v2/gates.ts` |
| Citations and reference list must agree | Built | `v2/consistency.ts` |
| FAQ may not repeat a section or state a figure the body does not | Built | `v2/consistency.ts` |
| Abbreviations counted for a non-specialist reader | Built | `v2/consistency.ts` |
| A section holding only a standing line is removed | Built | `v2/consistency.ts` |
| A rewritten piece states only figures its source holds | Built | `v2/consistency.ts` |
| A section must be about its heading | Not built: the check by shared words misjudged good sections, so it was withdrawn | |
| Second reviewer reads only when the first finds a fault | Built, with a setting to always use both | `v2/runner.ts` |
| Fixes as located edits before a rewrite | Built | `v2/runner.ts`, `v2/edits.ts` |
| Planner holds the six-rule benchmark standard | Built | `v2/prompts.ts` |
| Editor verdict in one tap, with reasons | Built | `v2/EditorVerdict.tsx`, `v2/feedback.ts` |
| Tag a selected passage | Built | same |
| Learn from edits a person saves | Built | same |
| Reviewers compared with editors, pass mark suggestion after 12 verdicts | Built; needs the verdicts | `v2/feedback.ts` |
| Weekly run clears waiting research requests | Built (scheduled task) | `skills/app-worker` |
| Product page list read from the sitemap | Built; the website refuses the automated reader (HTTP 403), so it runs from a saved copy until the web team allows it | `scripts/site-pages.ts` |
| Reference shelf of checked passages per program | Not built: each program costs plan usage and should start with the programs in use | |
| Related own articles offered for internal links | Not built: needs the sitemap or content feed the website refuses | |
| Weekly benchmark refresh and learning digest | Not built | |
| Runs that finish with the window closed | Not possible in the app as hosted: a run lives in the open page | |
