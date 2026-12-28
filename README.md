# Real Estate Investment Companion

**Tell it your budget and your goal. It finds real units in Egypt, compares how to pay for them, and shows what you might earn, in English or Egyptian Arabic.**

Buying property means juggling listings, payment plans, mortgages and guesses about resale. This companion puts them in one conversation and works for the buyer, not for any developer or brokerage.

**Who it is for:** home buyers and small investors in Egypt, and brokerages that want better-informed leads.

**What you get from one chat:**

- A shortlist from 16,000 real public listings, each linked to its source.
- Cash, installments and mortgage compared side by side, with the cheapest marked.
- Resale and rental projections as a low, middle and high case, plus the main risks.
- Policy answers with their sources.
- A shareable report, and a handoff to a broker if you ask for one.

<p align="center"><img src="docs/demo.gif" width="100%" alt="Demo on the live site: a buyer with 5M EGP asks for a rental investment in New Cairo, gets three matching units, sees the cheapest way to pay highlighted, reviews the range of returns, and asks about the cancellation and refund policy, answered with sources."/></p>

*Recorded on the live site with the real model. Waiting time is sped up.*

**Live demo:** UI https://reic-companion.mrwaanawad.workers.dev · API https://reic-companion-api.vercel.app/health · API docs https://reic-companion-api.vercel.app/schema/swagger

**Try it:** *"I have 5M EGP and want to rent it out in New Cairo for 5 years"*, then *"What is the cancellation and refund policy?"*, *"Build my report"* and *"I want to talk to a broker"*. Switch to Arabic in the header, or open the broker queue at `#/broker`.

> **Data:** unit prices are real public asking prices from PropertyFinder Egypt (August 2025, [Kaggle dataset](https://www.kaggle.com/datasets/hassankhaled21/egyptian-real-estate-listings), CC BY-SA 4.0). Area price history, rents, policy documents and brokers are simulated. Nothing here is investment advice.

## Highlights

- **The LLM never does the math.** Every number in a reply comes from a deterministic tool (Decimal financing calculators, trained models, Monte Carlo). A grounding check compares the figures in each reply against the session's tool outputs and the buyer's own numbers, and flags anything it cannot trace.
- **Ranges, not point guesses.** Area forecasts, unit values and returns come with calibrated intervals, and their coverage is measured in backtests.
- **Every model beats a baseline it was gated against.** The area forecast beats seasonal naive (MAPE 5.9% vs 20.4%), and on the real listings the unit value model beats an area-median baseline (MAE 26.2k vs 29.8k EGP/m², 80% interval coverage 0.80).
- **Arabic is part of the design.** Arabic documents, Arabic eval scenarios, an RTL interface, and Arabic risk text and reports.
- **Built like a production service.** Hexagonal modules enforced by import-linter, 216 backend tests (integration tests on real Postgres), seeded property tests for the financing math, CI on every push, OpenTelemetry, provider fallback with a circuit breaker, rate limits, and HMAC-signed webhooks.
- **Deployed end to end on free tiers.** Vercel container function for the API, Neon Postgres, Cloudflare static UI.

## How it works

```mermaid
flowchart LR
    U[Buyer<br/>React chat, EN/AR] -- SSE --> C[Companion agent<br/>Google ADK]
    C --> P[update_profile]
    C --> S[search_units]
    C --> F[compare_financing]
    C --> R[project_returns]
    C --> K[search_knowledge]
    C --> L[create_lead]
    C --> B[build_report]
    S --> INV[(Inventory<br/>Postgres)]
    F --> FIN[Decimal calculators<br/>installments · mortgage · PV]
    R --> MKT[ARIMA area forecast<br/>LightGBM value + rent]
    R --> SIM[Monte Carlo<br/>IRR · break-even · risks]
    K --> RAG[Hybrid RAG<br/>BM25 + vectors + RRF]
    L --> H[Leads + broker queue<br/>HMAC webhook]
    B --> REP[HTML/PDF report<br/>EN/AR, inline SVG]
    C --> G{Grounding check}
    G --> U
```

A typical turn: the buyer says *"I have 5M EGP and want to rent it out in New Cairo for 5 years."* The agent saves goal, budget, area and horizon to the profile, searches units within budget, compares the three payment routes on the best fit, and projects value and rent over 5 years. The UI then shows each result as an artifact (shortlist, financing table, fan chart, risk list) next to a short explanation. If the budget or goal is missing, the agent asks before it searches.

## The interface

- **Chat:** answers stream in token by token, with live tool status (for example "Checking inventory…").
- **Result cards:** a shortlist with a fit score per unit, a financing comparison table, a Plotly fan chart of value at P10/P50/P90, a risk list with levels, numbered citations, a handoff confirmation, and HTML/PDF report links.
- **Language:** a one-click switch between English and Egyptian Arabic. The whole layout flips to right-to-left, and the agent replies in the chosen language.
- **Broker page:** the lead queue with buyer profiles, filterable by status, behind the broker API key. Status moves new → contacted → qualified → closed through `PATCH /broker/leads/{id}`, which rejects invalid transitions.

## The pieces

| Module | What it does | Method |
| --- | --- | --- |
| `companion` | Chat agent, buyer profile, clarification policy, grounding check, SSE streaming | Google ADK `LlmAgent` with 7 function tools. Provider chain Anthropic → Gemini → Gemini fallback models (default `gemini-3.1-flash-lite`, used when the main model's quota runs out) with a circuit breaker, 60 s timeout and retries on 429/5xx. Sessions and transcripts persist in Postgres. Scripted `FakeLlm` for tests and offline demos |
| `inventory` | Unit search and goal-weighted shortlist | SQL filters + a scoring function per goal (live / rent / resell) |
| `financing` | Installments, mortgage, present-value comparison | Pure `Decimal` math, checked against reference values and seeded property tests |
| `market` | Area price forecast, unit value, rent | ARIMA(1,1,0) with drift on log prices and a rolling-origin backtest. LightGBM quantile regression (P10/P50/P90) widened by split conformal and promoted only if it beats the baseline. LightGBM rent model |
| `scenarios` | Value, rent, IRR, break-even, sensitivity | NumPy Monte Carlo over price growth (log-normal), inflation and vacancy (beta), plus a sensitivity table. Rule-based risk summary in EN/AR |
| `knowledge` | Cited answers from policy documents | BM25 + vectors (hashing / MiniLM / bge-m3) fused with reciprocal rank fusion. 16 EN/AR docs |
| `handoff` | Broker leads | Leads table, broker queue behind `X-API-Key`, webhook signed with HMAC-SHA256 over `timestamp.body`, sent in the background. Leads need the buyer's consent, stored with a timestamp |
| `reports` | Shareable report | Jinja2 HTML in EN/AR (RTL) with inline SVG charts. PDF through WeasyPrint (works in the deployed image, Arabic included; locally it needs GTK) |

Each module follows `domain / ports / application / adapters`. import-linter enforces 6 contracts: layers point inward, modules don't import each other, and domain/application code stays free of frameworks and vendors (no Litestar, SQLAlchemy, LightGBM or Google imports in the core). Cross-module calls go through gateways in `src/reic/bootstrap/`.

## Data

| Set | Content | Provenance |
| --- | --- | --- |
| Inventory (served) | 16,112 for-sale units in 990 compounds across the 12 areas, 1,724 payment plans, each unit linked to its listing | Real asking prices, PropertyFinder Egypt, Aug 2025, via Kaggle (CC BY-SA 4.0). `scripts/import_listings.py`; fields the listings lack are labelled assumptions, see [`demo_data/listings/README.md`](demo_data/listings/README.md) |
| Inventory (tests) | 12 districts, 15 fictional developers, 40 projects, 1,500 units, 82 payment plans | Synthetic, `scripts/generate_synthetic_data.py`, fixed seed, sha256 manifest; `scripts/seed.py --synthetic` |
| Brokers | 8 brokers with languages and covered areas; leads go to the least busy broker who speaks the buyer's language and covers their area | Simulated (`demo_data/synthetic/brokers.json`); the UI says so |
| Market | Monthly price index per area 2015-2026 with the 2016, 2022, 2023 and 2024 devaluation jumps; 5,000 rental listings | Synthetic, driven by the macro series below. With the real inventory, rents are scaled per area to real price levels |
| Macro | CPI, EGP/USD, CBE overnight rates | Real anchors from the World Bank and the CBE, each row with source URL and retrieval time (`demo_data/public/`). Monthly series are interpolated and labelled as such |
| Knowledge | 16 policy documents (10 EN, 6 AR): cancellation, installments, mortgage, registration (Shahr Akary), resale fees, delivery delays, maintenance, rentals | Sample policies written for the demo, typical of Egyptian developers, not any one company's |

## Evaluation

All numbers are real runs. The unit value row uses the real listings; the other market rows use synthetic data. Raw results are in `evals/results/`; regenerate them with `scripts/train_market_models.py`, `scripts/eval_rag.py` and `scripts/eval_agent.py`.

| Area | Metric | Result |
| --- | --- | --- |
| Area price forecast (ARIMA, rolling origin, 12 areas, 12-month horizon) | MAPE | **5.9%** (seasonal naive 20.4%) |
| | MASE | **0.94** (seasonal naive 3.03) |
| | 80% interval coverage | **0.77** (seasonal naive 0.32) |
| Unit value on real listings (LightGBM quantile, EGP/m², 16k units) | Holdout MAE | **26,171** (area-median baseline 29,764) |
| | 80% interval coverage after conformal | 0.80 |
| Unit value on synthetic units | Holdout MAE | 7,807 (baseline 17,176), coverage 0.74 |
| Rent (LightGBM) | Holdout MAE / MAPE | 6,587 EGP / 10.2% |
| RAG (26 questions, EN+AR, k=4, hashing embedder) | Recall@4, BM25 / vector / hybrid | 1.00 / 1.00 / 1.00 |
| | MRR, BM25 / vector / hybrid | 0.981 / 0.923 / 0.962 |
| Agent (10 scenarios, scripted provider, real listings) | Task success | 1.00 |
| | Clarification when budget missing | 1.00 |
| | Grounding (no untraced figures) | 1.00 |
| Agent (10 scenarios, live `gemini-3.1-flash-lite`, real listings) | Task success | 1.00 (last three runs 0.90 / 0.90 / 1.00; first run 0.60) |
| | Clarification when budget missing | 1.00 |
| | Grounding (no untraced figures) | 1.00 (first run 0.70) |
| | Mean seconds per scenario | 11.6 |

How to read the agent rows:
- **Scripted provider:** this row tests the tools, streaming and guardrails, not language-model quality. On synthetic inventory it scored 0.90: an Arabic rent request in Madinaty under 4M EGP had no matching unit. The real listings have one.
- **Live `flash-lite`:** the first run stopped after the shortlist and was flagged for untraced figures. Three fixes moved it to the numbers above: tool results now carry a `next` hint (search → financing → returns), the grounding check accepts figures from earlier turns and from the buyer, and "60 months" is no longer read as 60M. Two more deterministic aids closed the rest: an area named in the message always reaches the profile (the model sometimes dropped "مدينتي" and searched every area), and a saved phone or email carries a hint to call `create_lead`. A small model still varies run to run, hence the range.
- **`gemini-3.5-flash`:** it completed the full English buyer journey (profile → search → financing → returns, all artifacts) in about 21 s in the live smoke test. Its full 10-scenario eval did not fit the free tier (5 requests/minute, 20/day). With a key that allows it, run `scripts/eval_agent.py --provider gemini --pause 15`.

Tests: 216 backend tests (unit, API, seeded property tests, integration on embedded Postgres) and 12 frontend tests. `scripts/smoke_e2e.py` runs the full journey against a running stack: English buyer journey, knowledge answer with citations, HTML report, broker handoff with queue auth, and an Arabic session.

## Engineering notes

Things the live runs taught us, now handled in code:
- **Duplicated tool calls in streaming.** Gemini's SSE mode sends every function call twice, once as a partial chunk and again in the final event, so the trace showed each tool twice. Tool status now comes from final events only, with a regression test.
- **Model churn.** `gemini-2.5-flash` was closed to new keys, and `gemini-3.8-flash` hung until a 504. The default moved to `gemini-3.5-flash`, and Gemini calls now have a 60 s timeout and retries with backoff on 429/5xx before the provider chain sees an error.
- **Native dependencies in the image.** The first deploy crashed because LightGBM needs `libgomp1`, which slim Debian doesn't ship. It's now part of the image.
- **Public write endpoints.** Lead creation and chat creation are rate limited per client. Behind a proxy every request arrives from the proxy's address, so the client is the last `X-Forwarded-For` hop (the one the proxy appended; earlier hops can be forged).
- **Stateless instances.** On Vercel, two requests of one chat can land on different instances. A session created in one instance's memory returned 404 on the next message, so sessions are now saved to Postgres when they are created and after every turn.
- **Spent daily quota.** Once the main Gemini model's free daily quota runs out, every call used to retry the 429 before falling back, which stretched one buyer turn to almost 3 minutes. 429s are no longer retried, and a quota error benches that model for an hour.
- **Quoted secrets.** A key copied from `.env` with its quotes was rejected by Gemini (`API key not valid`). Secrets are now pushed unquoted.
- **Schema-safe prompts.** ADK treats `{...}` in instructions as state templates, so the profile JSON broke prompts. The instruction is now passed as a callable.

## Quickstart

```
uv sync --all-extras
python scripts/dev_stack.py --provider fake     # embedded Postgres, migrations, seed, API on :8000
cd frontend && npm install && npm run dev       # UI on :5173
python scripts/smoke_e2e.py                     # end-to-end check against the running API
```

You don't need Docker, a Postgres install or an API key: `dev_stack.py` starts an embedded Postgres, and the `fake` provider is scripted. Use `--provider gemini` (with `GEMINI_API_KEY`) for the real model.

Checks: `uv run ruff check . && uv run ruff format --check . && uv run lint-imports && uv run pytest`.

```
src/reic/
  bootstrap/        app factory, dependency wiring, cross-module gateways, rate limit
  modules/<name>/   domain / ports / application / adapters (inbound, outbound)
  shared/           settings, database, observability
frontend/           React + Vite UI (chat, artifacts, broker page, EN/AR)
scripts/            data generation, seeding, training, evals, dev stack, smoke test
evals/              RAG gold set and recorded results
migrations/         Alembic (pgvector, inventory and market, leads)
demo_data/          synthetic data, public anchors, policy documents
```

Design details: [`architecture.md`](architecture.md).

## Configuration

- **LLM:** set `LLM_PROVIDER` to `fake` (default), `gemini` (`GEMINI_API_KEY`, `GEMINI_MODEL`, default `gemini-3.5-flash`; `GEMINI_FALLBACK_MODELS`, default `["gemini-3.1-flash-lite"]`) or `anthropic` (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`). In `anthropic` mode, Gemini is the fallback when a Gemini key exists.
- **Financing assumptions:** discount rate 22%, mortgage 24% over 10 years with 20% down, inflation 15%. They are settings, and the outputs show them.
- **Abuse protection:** `RATE_LIMIT_PER_MINUTE` (default 20) applies per client to `POST /leads` and chat session/message creation. `RATE_LIMIT_STORE=postgres` shares the counters across instances (in-memory by default). `CLIENT_IP_HEADER` names a trusted proxy header (`Fly-Client-IP` on Fly.io).
- **Broker handoff:** `BROKER_API_KEY` guards the broker queue. `WEBHOOK_URL` + `WEBHOOK_SECRET` turn on the signed lead webhook (`X-REIC-Signature: sha256=<hex>`, `X-REIC-Timestamp`).
- **Observability:** `OTEL_ENABLED=true` traces every HTTP request with OpenTelemetry (OTLP export).

See `.env.example` for every setting.

## API

- `GET /health`
- `POST /chat/sessions`, `POST /chat/sessions/{id}/messages` (SSE), `GET /chat/sessions/{id}` (saved transcript), `GET /chat/sessions/{id}/profile`
- `GET /reports/{session_id}?lang=en|ar&format=html|pdf`
- `POST /financing/installments`, `/financing/mortgage`, `/financing/compare`
- `POST /inventory/search`, `/inventory/shortlist`; `GET /inventory/units/{code}`, `/inventory/areas`
- `GET /market/areas/{area_id}/forecast`; `POST /market/unit-value`, `/market/rent`
- `POST /scenarios/simulate`, `/scenarios/risk`
- `GET /knowledge/search`
- `POST /leads`; `GET /broker/leads`, `PATCH /broker/leads/{id}` (header `X-API-Key`)

## Deploy

| Part | Where | Notes |
| --- | --- | --- |
| API | Vercel container function `reic-companion-api` (Frankfurt, Hobby plan) | `Dockerfile` run as a container through `vercel.json` services; scales to zero, cold start about 8 s. The container runs `alembic upgrade head` and then the API |
| Database | Neon Postgres (Frankfurt) | Seeded with `scripts/seed.py` |
| UI | Cloudflare Workers static assets | `frontend/wrangler.jsonc`, SPA fallback |

API: `vercel link`, then add `PORT=8080`, `APP_ENV=prod`, `LLM_PROVIDER=gemini`, `CLIENT_IP_HEADER=X-Forwarded-For`, `RATE_LIMIT_STORE=postgres`, `CORS_ORIGINS`, `DATABASE_URL`, `GEMINI_API_KEY` and `BROKER_API_KEY` with `vercel env add <NAME> production`, then run `vercel deploy --prod`. `.vercelignore` keeps the frontend, tests and docs out of the upload. The same `Dockerfile` runs on any container host (Fly.io, Cloud Run). The image leaves out the `retrieval` extra (sentence-transformers) to stay small.

UI: from `frontend/`, run `VITE_API_URL=<API URL> npm run build`, then `npx wrangler deploy`. Add the UI origin to `CORS_ORIGINS`.

The live demo runs on a free-tier Gemini key. After about 20 `gemini-3.5-flash` requests a day, chat falls back to `gemini-3.1-flash-lite`; every other endpoint keeps working.

## Stack

Python 3.12 · uv · Litestar · Pydantic · SQLAlchemy 2 + Alembic · PostgreSQL (pgvector-ready) · Google ADK · Gemini / Claude (LiteLLM) · LightGBM · statsmodels · scikit-learn · NumPy · Jinja2 + WeasyPrint · OpenTelemetry · React 19 + TypeScript + Vite · i18next (EN/AR, RTL) · Plotly.js · pytest · ruff · import-linter · GitHub Actions · Vercel · Neon · Cloudflare

## Limitations

- Unit prices are real asking prices, but a fixed snapshot from August 2025. Area price history, rents, policy documents and brokers are simulated, so projections are illustrative and not advice.
- Backtests use 3 origins per area on a short synthetic series, so the metrics are optimistic about real markets.
- The RAG eval uses the hashing embedder on a small corpus, and the gold set is easy.
- Live agent numbers so far are from `gemini-3.1-flash-lite`. A full `gemini-3.5-flash` eval needs a paid-tier key.
- Chat sessions persist in Postgres; after a restart the agent gets a short recap of the conversation, not the full model history. The knowledge index lives in memory. Rate-limit counters live in Postgres (`RATE_LIMIT_STORE=postgres`), so every instance shares one limit.
- No user accounts: the browser keeps the session id. The privacy page (`#/privacy`) states what is stored and when contact details reach a broker.
- The container uses the hashing embedder; add the `retrieval` extra for MiniLM or bge-m3.
- No cross-encoder reranker. Hybrid retrieval already reaches Recall@4 = 1.00 on the gold set, so it wasn't needed at this corpus size.

## License

MIT. See [LICENSE](LICENSE).
