# Content Engine on n8n and OpenRouter

This folder turns the content engine into a service your own tools can call. n8n runs the process. OpenRouter supplies the models, and a single file decides which model each role uses.

## How the parts fit

```
 your form, CMS or chat tool
            |  HTTPS + webhook key
            v
   +------------------+        service token        +----------------------+
   |       n8n        | --------------------------> |    engine service    |
   |  4 workflows     |   one stage at a time       |  prompts, checks,    |
   |  waits, limits,  | <-------------------------- |  scoring, firewall   |
   |  approvals,      |   state, cost by role       |  role map            |
   |  notices         |                             +----------+-----------+
   +------------------+                                        |  OpenRouter key
                                                               v
                                                     OpenRouter (a model per role)
```

| Part | What it owns | Where it lives |
|---|---|---|
| n8n workflows | The order of work, waiting, the spending limit, the brief approval, notices, the weekly upkeep | `n8n/workflows/*.json` |
| Engine service | The 18 role prompts, the automatic checks, the scoring, the competitor firewall, the knowledge pack, each run's files | `scripts/serve.ts` |
| Role map | Which model, fallbacks, effort and length each role gets | `config/models.openrouter.json` |

The model calls are made by the engine service, not by n8n nodes. That is deliberate: the prompts, the checks and the firewall stay in one tested place, and the OpenRouter key sits in one container instead of in a workflow tool many people can open.

## The four workflows

| File | Starts on | What it does |
|---|---|---|
| `1-create-a-piece.json` | `POST /webhook/content-engine/pieces` | Creates a run, answers at once with its id, then moves it one stage at a time until it is finished. Checks the spending limit before every stage. Can pause after the brief for a person to approve. Send `{ "id": "..." }` to the same address to resume a stopped run. |
| `2-editor-desk.json` | `GET .../status?id=`, `GET .../article?id=`, `POST .../verdict` | Lets an editor's tool read where a piece stands, fetch the article, and record accept or reject. Verdicts feed the pass mark calibration. |
| `3-weekly-upkeep.json` | Mondays 05:20, or by hand | Refreshes the live feeds and checks that every model in the role map still exists on OpenRouter. Warns if one does not. |
| `4-failures.json` | Any failure in the other three | Sends one notice with the workflow, the node and a link to the execution. It needs no activation. |

## The role map

Open `config/models.openrouter.json`. Four tiers name a model once; each role points at a tier, or names its own model.

| Tier | Roles | Why |
|---|---|---|
| reasoning | strategist, researcher, repo-builder | Planning and evidence need the strongest model |
| writing | writer, humanizer | Long output, voice |
| review | guardian, search-reviewer, auditor, red-team | Judgement against the rubric. Put one reviewer on a model from a different provider if you want a second opinion that does not share the writer's habits |
| clerical | keyword-researcher, plain-language-editor, visual-director, distributor, feedback-loop, the three scouts | Short structured work; a cheaper model is enough |

To change a model: edit the file, restart the engine container, call `GET /models/check`. The map also sets `provider.data_collection` to `deny`, which asks OpenRouter to route only to providers that do not keep or train on your prompts.

The model ids in the shipped map were checked against OpenRouter's live list on 23 Dec 2026 and all exist. Models are retired over time, so run the check again after any change; the weekly upkeep does it for you.

## Set it up

1. In `n8n/`, copy `.env.example` to `.env` and fill it in. The file tells you how to make the random values. Your OpenRouter key goes here and nowhere else.
2. Run `docker compose up -d --build`. Put your HTTPS proxy in front of port 5678.
3. Open n8n and create your owner account.
4. Create two credentials of type **Header Auth**, with exactly these names:
   - `Content Engine service token`: name `Authorization`, value `Bearer ` followed by your `CE_SERVICE_TOKEN`.
   - `Content Engine webhook key`: name `X-Engine-Key`, value a new random string. Callers send it with every request.
5. Import the four files in `n8n/workflows/`. Import `4-failures.json` first. If n8n shows a credential as missing on a node, pick the credential of the same name.
6. In each workflow open the **Settings** node. Set `notify_url` to a Slack or Teams incoming webhook if you want notices. `service_url` is already right for the compose file. `budget_usd` is the most one piece may spend.
7. In workflows 1 to 3 open the workflow settings and choose `Content Engine 4: failures` as the error workflow, if the import did not keep it.
8. Activate workflows 1, 2 and 3. Run workflow 3 once by hand and read the result: it must say every model exists.

## Use it

```bash
# Start a piece. The answer is immediate: { "id": "...", "accepted": true }
curl -X POST "$N8N/webhook/content-engine/pieces" -H "X-Engine-Key: $KEY" -H "Content-Type: application/json" \
  -d '{ "topic": "Detecting Kerberoasting", "format": "blog:seo", "persona": "practitioner", "approve_brief": true, "budget_usd": 8 }'

# Where it stands, what it has cost, which model answered for each role
curl "$N8N/webhook/content-engine/status?id=$ID" -H "X-Engine-Key: $KEY"

# The finished article (path defaults to final/article.md; the status lists every file)
curl "$N8N/webhook/content-engine/article?id=$ID" -H "X-Engine-Key: $KEY"

# The editor's verdict
curl -X POST "$N8N/webhook/content-engine/verdict" -H "X-Engine-Key: $KEY" -H "Content-Type: application/json" \
  -d '{ "id": "'$ID'", "accepted": true, "editor": "Editor" }'

# Resume a run that stopped (limit reached, a stage failed, brief rejected)
curl -X POST "$N8N/webhook/content-engine/pieces" -H "X-Engine-Key: $KEY" -H "Content-Type: application/json" -d '{ "id": "'$ID'" }'
```

Fields a new piece accepts: `topic` (required), `format`, `keyword`, `persona` (`beginner`, `practitioner`, `executive`), `persona_name`, `product_codes`, `secondary`, `sme` (expert notes), `product` (product facts), `author`, `reviewer`, `url`, `approve_brief`, `budget_usd`.

`approve_brief` only pauses when `notify_url` is set, because the approve and reject links are sent there.

## What makes it fit for a company

| Need | How it is met | Still yours to do |
|---|---|---|
| Keys | OpenRouter key only in the engine container. n8n holds two tokens in its encrypted credential store. No key in any workflow file or in the repository | Use your secret manager to inject `.env` |
| Who may call | Every webhook needs the webhook key. The engine refuses any call without the service token and is not reachable from outside the compose network | Put n8n behind your single sign-on and HTTPS proxy. Rotate both tokens on a schedule |
| Spending | A limit per piece, checked before every stage. Cost and model recorded per role for every run | Set a monthly limit on the OpenRouter key itself |
| Reliability | Each stage runs in its own process. Busy answers are retried with backoff. Each role has fallback models. A stopped run resumes from the stage that failed | For volume, run n8n in queue mode with workers and Redis |
| Human control | Optional approval of the brief. Editor verdict recorded per piece | Decide who receives the approval links |
| Audit | n8n keeps each execution for 14 days. Each run folder keeps every draft, review, score and a usage log | Back up the Postgres and engine volumes |
| Data handling | `data_collection: deny` in the role map. The competitor firewall and the checks run before anything is returned | Your company's decision on sending internal material through OpenRouter and the model providers behind it. Until that is made, keep unpublished internal documents out of `sme` and `product` |
| Change control | Workflows are generated from `scripts/n8n-build.ts` and tests fail if a file drifts | Keep the role map under review like code |

## What was proven, and what was not

Proven on 23 Dec 2026 with n8n 1.123.111 installed locally, the engine service, and a stand-in for OpenRouter that answers each role:

- All four workflows import and run.
- A piece goes from the webhook to finished through every stage, with each role sent to its own model and its fallback.
- A wrong webhook key is refused (403). A request that does not fit is refused with the reason (400).
- The brief approval pauses the run and the approve link continues it.
- The spending limit stops a run, sends a notice, and the failures workflow reports it. The same run then resumes to the end.
- A model service that is down stops the run with a clear notice.
- Status, article and verdict work through the editor desk.
- The weekly upkeep runs and names models missing from the list.
- Every model id in the shipped role map exists on OpenRouter's live list (read through the engine service's own check).

Not proven:

- A finished piece on real models. One real run on 23 Dec 2026 went through n8n to the first review and its revision (score 68.6 against a pass mark of 82, held down mainly by missing expert input and author names) and was then stopped by its $8 limit, as designed. Research with whole-page browsing cost $4.76 of that, which is why the role map now uses snippet search (`web.engine: exa`). Snippet search sends the search queries to one more outside service.
- The Docker files were written but not built here.
- Web research through OpenRouter uses its web plugin, which cannot block domains the way the direct backend does. The firewall still scrubs competitor mentions from research before any later stage reads it, and the role is told which domains are off limits.
- Whitepaper PDF output needs a browser in the engine image; the image does not include one.
