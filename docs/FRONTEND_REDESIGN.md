# Passenger frontend redesign — 23 November 2026

## What changed

The landing page and `/dashboard` now use one visual system: the Nexus reference's ink/navy surfaces, lime actions, editorial headings, mono labels, rounded cards and restrained motion. The reference is a marketing site, not a dashboard, and has no complete light/system theme. TripRescue adds a readable light counterpart and preserves a normal pointer, keyboard focus and reduced-motion support.

An unfinished six-page dashboard scaffold already existed when this work began. This work completed its integration and fixed state, theme and navigation gaps rather than replacing working backend services.

| Original / new file | Responsibility and meaningful change |
|---|---|
| `src/components/passenger.tsx` | Coordinates authenticated conversations, confirmations and six separate sections; URL hash restores the selected section. |
| `src/components/flight-planning.tsx` | Retired the oversized mixed-workflow presentation; compatibility export points to the extracted flight page. |
| `src/components/passenger.module.css` | Retired unused monolithic passenger styles; active layout styles live in `dashboard/dashboard.module.css`. |
| `src/components/passenger/api.ts` | Shared existing passenger API transport; preserves errors and supports request cancellation. |
| `src/components/passenger/useJourney.ts` | Conversation-scoped saved journey/recovery refresh; aborts stale requests, prevents overlapping polls and refreshes after demo actions. It does not execute monitoring jobs. |
| `src/components/dashboard/DashboardLayout.tsx` | Sidebar, mobile navigation, keyboard dismissal, focus return, skip link and clear page headings. |
| `OverviewPage.tsx` | Current journey, saved conversations, cancellation alert and next-step navigation. |
| `AssistantPage.tsx`, `RequirementEditor.tsx` | Chat/history, interpreted requirements, explicit confirmation, inline correction drafts and inference/fallback labels. Editing drafts does not search or silently change confirmed requirements. |
| `FlightsPage.tsx` | Compact expandable cards, local sort/filter, comparison table, qualified alternatives, source/freshness and explicit search. |
| `TripsPage.tsx` | Saved journeys, fictional reservations, monitoring progress, existing approval actions and recovery navigation. |
| `RecoveryPage.tsx` | Plain cancellation explanation and next steps; evidence, diagnostics, provenance and audit timeline remain expandable. Explicit investigation retry consent is retained. |
| `SettingsPage.tsx` | Shared light/dark/system selection and existing demo-session controls, privacy and safety information. |
| `src/components/ui/ThemeProvider.tsx`, `ThemeToggle.tsx` | One persisted theme key, system/media updates, cross-tab synchronization, storage failure fallback and reduced motion. |
| `src/app/layout.tsx`, `globals.css` | Prepaint theme initialization and shared theme tokens across public and internal pages. |
| `src/components/sections/*`, `layout/*` | Shared action tokens; misleading real-monitoring, compensation and testimonial claims replaced with accurate educational/simulated descriptions. |

The dashboard file names in the table are under `src/components/dashboard/` unless otherwise stated.

## Preservation and limits

No backend service, schema, credentials, persistent local database, provider activation or n8n configuration was changed for this redesign. Existing endpoints, session ownership, origin protection, immutable approvals, citation validation and bounded retries remain in use. Research results remain separate from synthetic reservations. No real booking, payment, refund or airline messaging is offered.

The browser refreshes saved state; an independent worker or the existing n8n workflow must run for simulated monitoring. This redesign's tests exercise the worker endpoint and closed-tab recovery. They do not constitute a new live n8n execution or a live SerpApi/OpenRouter verification. Provider results and failed-investigation retry UI tests use explicitly fictional fixtures. Policy evidence still requires its existing review process; a polished interface does not verify an entitlement.

## Manual walkthrough

1. Open `/`, then enter `/dashboard`. Choose **Start private demo** if no session is active.
2. In **AI Assistant**, enter a fictional route, future date, budget and time preference. Review the interpreted fields. **Edit travel details** prepares a correction for you to send; then confirm the validated requirements.
3. Open **Explore Flights** and explicitly search if your existing research provider is configured. Compare saved results using sort/filter controls; these controls do not request another search. Alternatives remain clearly qualified. Disabled providers show an honest unavailable state.
4. In **My Trips**, approve a clearly labeled fictional demonstration. Its route/preferences come from the confirmed conversation. No airline ticket is created.
5. Keep the existing backend worker/n8n running. You may close the tab. Reopen the same private session and view the updated journey.
6. Open **Recovery Center** for cancellation status, next steps and investigation progress. Expand evidence to inspect review status, citations and provenance. Failed investigations require explicit consent before bounded retry.
7. Use **Settings** to change light/dark/system theme; refresh and visit the landing page to verify persistence. On mobile, use the menu button; Escape closes it and restores focus.

## Verification evidence

The automated checks and screenshot inventory are recorded in `VALIDATION.md`. Screenshots under `artifacts/stage1/artifacts/redesign/` are actual browser captures, not generated designs. The six internal sections are captured at 1440×1000 and 390×844 in both themes. Files ending `flight-cards-fixture.png` show rendered fictional API fixtures, not verified live offers.

Contrast checks cover primary text, muted text, accent text and action labels against their token backgrounds (at least 4.5:1). This is targeted verification, not a complete WCAG certification. Mobile containment, keyboard navigation, system theme changes and reduced-motion handling are covered. Browser and unit tests use disposable data; existing `.triprescue` records are not opened by the isolated suite.
