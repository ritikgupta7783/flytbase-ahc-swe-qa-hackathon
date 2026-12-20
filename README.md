# Live Incident Response — FlytBase Agentic Development & QA Assignment

**Candidate:** Ritik Kumar Gupta  
**Scholar ID:** 2312065  
**Institution:** National Institute of Technology Silchar (NIT Silchar)  
**Department:** Computer Science and Engineering (CSE)

**Repository:** https://github.com/ritikgupta7783/flytbase-ahc-swe-qa-hackathon

> A focused prototype extending the supplied FlytBase Cockpit starter kit with an incident-response workflow and a Playwright end-to-end QA runner. The project demonstrates a healthy baseline, detection of an injected socket-refusal fault, and recovery after clearing that fault. It is not a complete or production-ready emergency-response platform.

---

## 1. Project overview

Live Incident Response is a shared workspace concept for people responding to an emergency. The supplied starter kit provides the Cockpit, simulator, map, telemetry, video, socket infrastructure and fault-control system. This project adds an incident lifecycle and tests the critical multi-user workflow.

### Implemented workflow

1. An owner creates an incident.
2. The backend generates an incident ID, invitation code and owner ID.
3. A responder joins using the incident ID and invitation code.
4. The owner and responder can see the participant list.
5. A participant sends an incident message and the other session sees it.
6. The owner ends the incident.
7. The responder sees the ended state.
8. New join and message requests are rejected after closure.

The workflow was exercised in two separate browser sessions and automated through Playwright.

## 2. What was built

### Incident API

Implemented in `backend/src/incidents/router.ts`, mounted from `backend/src/app.ts`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/incidents` | Create an incident and its owner participant |
| `GET` | `/api/incidents/:id` | Retrieve incident details |
| `POST` | `/api/incidents/:id/join` | Validate invitation code and add a participant |
| `POST` | `/api/incidents/:id/messages` | Add a participant message |
| `POST` | `/api/incidents/:id/end` | Allow the owner to end the incident |

The API validates required fields, invitation codes, participant membership and incident status. Attempts to join or send messages after closure return HTTP `409 Conflict`.

### Cockpit UI

`frontend/src/components/IncidentPanel.tsx` is mounted in `frontend/src/pages/CockpitPage.tsx`.

The panel supports incident creation, joining, participant display, messaging, activity entries and owner-controlled closure. The panel refreshes incident information through HTTP polling every three seconds. This is polling-based synchronisation, not a server-pushed WebSocket incident-update channel.

### Existing starter-kit infrastructure

The starter kit provides the Cockpit map, simulated drones, telemetry, video, socket communication and control/fault dashboard. These capabilities were extended/integrated, not independently rebuilt from scratch.

## 3. Architecture

```text
 Owner browser session             Responder browser session
          |                                  |
          +----------- React Cockpit --------+
                         |
                 IncidentPanel.tsx
                         |
              HTTP REST requests / polling
                         |
                Express incident router
                         |
              Process-local in-memory Map
                         |
                Incident state and events

 Existing FlytBase starter kit:
 Cockpit map + drone simulator + telemetry + video + socket
                         |
                Control / fault API

 Playwright QA runner
       |                         |
  Owner page                Responder page
       |                         |
       +---- UI and API assertions
                         |
          HTML / JSON / screenshot reports
```

### Main design decisions

- Keep incident lifecycle operations in a dedicated backend router.
- Keep the UI in a focused React component mounted in the existing Cockpit.
- Use two browser pages to test collaboration across sessions.
- Assert user-visible outcomes as well as API behaviour.
- Keep the QA suite deterministic and focused on the critical incident journey.
- Do not use the fault-control API as the test oracle; the runner observes application behaviour.

## 4. Technology stack

| Area | Tools |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express, TypeScript |
| Browser automation | Playwright, Chromium |
| Runtime | Docker Compose, Node.js |
| Version control | Git, GitHub |
| AI assistance | ChatGPT-assisted planning, coding guidance and debugging |

The QA runner is deterministic Playwright automation, not an autonomous exploratory AI agent or multi-agent orchestration framework.

## 5. Run locally

### Prerequisites

- Docker Desktop with WSL2 on Windows, or Docker Engine and the Compose plugin.
- Git.
- Internet access for the initial image build and map tiles.
- The starter kit's required ports must be available.

### Start the application

From the repository root:

```bash
docker compose watch
```

Keep this terminal running while using the application.

| Service | URL |
|---|---|
| Cockpit and Incident Response | http://localhost:4010 |
| Starter-kit control dashboard | http://localhost:4000/dashboard |
| Backend API host | http://localhost:4000 |

### TypeScript validation

In a separate terminal:

```bash
npm run typecheck
```

This runs the TypeScript checks for the backend, simulator, frontend and protocol workspaces.

### Run the QA suite

```bash
node qa-agent/agent.mjs
```

The application must be running first.

### Stop the application

```bash
docker compose down
```

For starter-kit API, socket and fault details, see [`docs/reference.md`](docs/reference.md).

## 6. QA automation and behavioural oracle

The runner is `qa-agent/agent.mjs`. It launches Chromium and creates two pages representing an incident owner and responder. It combines browser-visible assertions with API validation.

### Current automated checks

1. Cockpit and Incident Response panel load.
2. Socket status becomes connected and remains connected for five seconds.
3. Owner creates an incident.
4. A second responder joins.
5. Owner session displays the responder.
6. Responder message appears in the owner's session.
7. Owner ends the incident.
8. Responder session displays the ended state.
9. Ended incident rejects a new message.
10. Ended incident rejects a new join.

The behavioural oracle is based on expected user outcomes. For example, a join is not considered fully successful merely because the API responds: the owner page must also display the responder. Likewise, a sent message must appear in the other session.

The socket test waits for the visible `socket connected` state, then samples it approximately every 250 ms for five seconds. A change during that observation window fails the check.

Each run generates timestamped HTML and JSON reports plus screenshots under `qa-agent/reports/<run-id>/`.

## 7. Verified QA results

Three runs were recorded on 20 December 2026.

| Scenario | Report run ID | Result | Interpretation |
|---|---|---:|---|
| Healthy baseline | `2026-12-20T10-37-40-678Z` | **10/10 passed** | All current checks passed; socket remained connected for five seconds (17 observations). |
| Socket refusal injected | `2026-12-20T10-39-06-189Z` | **9/10 passed** | Socket-health assertion timed out waiting for `socket connected`; the other nine incident workflow checks passed. |
| Fault cleared / recovery | `2026-12-20T10-42-02-421Z` | **10/10 passed** | Socket returned to connected and remained stable for five seconds (16 observations). |

### Fault-detection evidence

The demonstrated fault was the starter kit's `socket-refuse` fault. While active, the normal socket-health check failed with:

```text
page.waitForFunction: Timeout 8000ms exceeded.
```

The QA runner was not told which fault was active and did not query the fault list to decide whether the check should pass. It detected the effect through its normal connection-health assertion.

After the fault was cleared, the same suite passed 10/10 again. This provides recorded healthy, faulted and recovered runs.

Report directories:

```text
qa-agent/reports/2026-12-20T10-37-40-678Z/
qa-agent/reports/2026-12-20T10-39-06-189Z/
qa-agent/reports/2026-12-20T10-42-02-421Z/
```

These report directories are generated locally. They are available on GitHub only if the report artifacts have been committed and pushed.

## 8. Fault injection

The starter kit documents the following fault types:

- `socket-kick` — disconnects Cockpit socket clients once.
- `socket-refuse` — refuses socket handshakes for a configured window.
- `socket-delay` — delays telemetry.
- `socket-drop` — drops a percentage of telemetry messages.
- `sim-offline` — makes the simulator unavailable.
- `video-freeze` — removes the stream path so the player freezes and recovers.
- `video-stutter` — reduces stream frame rate.
- `video-degrade` — reduces stream resolution and bitrate.
- `video-flicker` — periodically restarts a stream.

**Only socket refusal has been demonstrated end-to-end with the current QA runner.** The other fault types are available in the starter kit but are not claimed as individually detected by this test suite.

Example: activate socket refusal, run QA immediately, then clear faults:

```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/control/fault" -ContentType "application/json" -Body '{"kind":"socket-refuse","seconds":30}'

node qa-agent/agent.mjs

Invoke-RestMethod -Method Delete -Uri "http://localhost:4000/api/control/fault"
```

Run the final command even if the QA run reports a failure, so the environment is returned to normal.

## 9. Coverage against the three testing levels

| Level | Current status | Evidence / remaining gap |
|---|---|---|
| **Level 1 — Functional UI and E2E** | Implemented for core workflow | Cockpit load, create, join, participant display, messages, closure and post-closure rejection. Comprehensive visual regression, responsive, accessibility and usability suites remain future work. |
| **Level 2 — API and data** | Partially covered | Incident lifecycle validation and HTTP 409 rejection. Map/geospatial correctness, telemetry freshness/order/schema and video freeze or freshness oracles are not yet implemented. |
| **Level 3 — Multi-user and network** | Partially covered | Two-session synchronisation, socket refusal detection and recovery. Durable persistence, load, long-running, production permissions/security and audit-history testing remain future work. |

## 10. Cost and flakiness controls

- Small deterministic suite focused on critical workflows.
- Stable `data-testid` selectors.
- Explicit waits and bounded timeouts instead of arbitrary long sleeps.
- Separate owner and responder pages.
- Both UI and backend outcomes are checked.
- Fixed five-second socket observation window.
- Timestamped HTML, JSON and screenshot evidence.
- Fault-control state is not used as the QA oracle.
- No external paid model call is needed for each test execution.

These choices aim to reduce execution overhead and flaky assertions. No numerical cost savings are claimed.

## 11. Known limitations and engineering trade-offs

This is a prototype, not a production-ready emergency-response system.

- Incident data is stored in a process-local in-memory Map and is lost when the backend restarts.
- There is no durable database or persistent append-only audit log.
- Participant identity is client-supplied; production authentication and authorisation are not implemented.
- Invitation-code access is a prototype, not a security-reviewed access system.
- The current incident GET response includes the invitation code; this should be changed to avoid exposing the bearer credential.
- Duplicate participant joins are not prevented.
- A participant leave endpoint is not implemented.
- Incident state refresh uses three-second HTTP polling.
- Full participant GPS, shared map annotations/areas, media sharing and incident review are not implemented by this extension.
- The current QA suite does not comprehensively test every Level 2 and Level 3 category.

## 12. Two-week improvement roadmap

### Week 1 — Product reliability

1. Replace in-memory storage with PostgreSQL or another durable database.
2. Add participant leave and rejoin behaviour.
3. Prevent duplicate joins.
4. Implement scoped, expiring and revocable invitation tokens.
5. Add server-side identity and permission checks; stop returning invitation secrets in ordinary incident reads.
6. Add persistent, timestamped incident event history.
7. Improve synchronisation and reconnect/state-resynchronisation behaviour.

### Week 2 — Advanced QA

1. Add telemetry freshness and schema validation.
2. Test delayed and dropped telemetry.
3. Add video freeze and stutter detection.
4. Add map/geospatial correctness checks.
5. Add responsive, accessibility and usability tests.
6. Add security/permission, long-running and concurrency tests.
7. Introduce requirement-to-test traceability and CI execution.

---

## Engineering summary

The delivered work adds a working multi-session incident workflow to the FlytBase Cockpit starter kit and a repeatable Playwright-based QA suite.

The suite passed all ten checks in a healthy baseline, detected an injected socket-refusal fault (9/10, with the socket-health check failing), and returned to 10/10 after the fault was cleared. The project documents both demonstrated behaviour and remaining engineering gaps without presenting the prototype as production-ready.
