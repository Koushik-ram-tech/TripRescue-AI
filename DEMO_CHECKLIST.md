# Final local demonstration checklist

## Before presenting

- [ ] Start with `PROJECT_COMPLETION.md`; separate live evidence, dated evidence and fixtures.
- [ ] Keep the Mac awake and connected. Use fictional passengers only.
- [ ] Open `http://127.0.0.1:3000/dashboard`. If stopped: `cd /path/to/TripRescue && npm run dev`. Do not start a second app against the same database.
- [ ] Open Docker Desktop and `http://localhost:5678`. Existing workflow must be published and enabled. If its container is stopped: `docker compose -f automation/n8n/compose.yaml up -d`.
- [ ] Keep host networking/authenticated worker settings unchanged. No duplicate workflow or concurrent CLI scheduler.
- [ ] Keep credentials off screen. Do not open `.env.local` during the presentation.
- [ ] Check remaining provider allowance privately; do not top up, purchase credits or enable paid fallback.
- [ ] Use a future date (example: 8 December 2026) and keep saved evidence/screenshots ready.

## Main walkthrough

- [ ] Start/reopen private traveler session. Enter BLR–BOM, date, passengers and budget.
- [ ] Show actual inference label; edit/clarify and explicitly confirm requirements.
- [ ] Optional voice: consent → record → stop → edit → composer → Send. Show play/stop/mute. Keep it short; avoid repeated calls.
- [ ] Search once. Explain results, warnings and alternatives. Never call research results booked tickets.
- [ ] Create the separately labeled synthetic reservation; show the connected itinerary.
- [ ] Close the passenger tab. Leave app and n8n running for at least 70–90 seconds.
- [ ] Reopen the same session. Show simulated cancellation, recovery case and next steps.
- [ ] Expand investigation details: show its true status, applicable evidence warnings and missing facts. Do not claim unvalidated inference or entitlement.
- [ ] Show independent-worker evidence: live 24 Nov executions 5373/5376 matched DB audits and one case; fresh isolated closed-tab/restart regression passed. Current 27 Nov execution 8615 was an idle tick, not a new cancellation.

## Provider and environment fallbacks

| Problem | Safe presentation fallback |
|---|---|
| Microphone denied or Sarvam unavailable | Type the same request. Show the two-call live adapter evidence in `artifacts/completion/sarvam-live.json`; label browser voice captures as fixtures. Do not claim a live microphone success. |
| Sarvam 402 or local call cap | Continue with text. No credit purchase or counter reset. |
| OpenRouter intake unavailable | Use the visibly labeled local parser and an explicit English route/date/budget. Review structured requirements. |
| SerpApi unavailable/quota exhausted | Show already-saved research or the dated live screenshot/evidence. Clearly label it historical and not current availability. Continue to the independent fictional demo; never invent fares. |
| Recovery timeout/429/invalid output | Show saved case, deterministic next steps and exact failure status. Explain no validated LLM answer was accepted. Retry only explicitly after cooldown; avoid a retry loop. |
| n8n idle result | `synthetic: []` / `processed: false` means no job claimed on that tick. Wait for due jobs; do not label an idle response a processed disruption. |
| App/n8n offline | Start the existing app/container, confirm workflow is enabled and wait for pending jobs. Do not remove volumes, reset DB or change secrets. |
| Worker still unavailable during presentation | Show the prior matched live audit and current regression log as recorded evidence. State that this presentation's live run is unavailable. Never manually fabricate a cancellation. |

## Closing statement

“TripRescue is a passenger-first local academic prototype. It demonstrates real flight research and speech APIs, and a clearly separate synthetic booking, monitoring and recovery workflow. It does not issue airline tickets or execute airline actions.”

Do not equate successful tests with all faculty deliverables: genuine interviews/pilots, deployment and reviewed grounding accuracy need their own evidence if required by the rubric.
