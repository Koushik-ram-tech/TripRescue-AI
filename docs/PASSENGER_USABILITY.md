# Passenger usability improvements

Focused changes to Explore Flights, My Trips and Recovery Center. The existing ocean-blue palette, theme controls, navigation and backend contracts are preserved.

## What changed

- **Explore Flights:** a compact count summary distinguishes checked matches from alternatives needing review. Cards prioritize airline, route, total price/currency, duration/stops and departure/arrival. Secondary flight details and comparison tables expand on demand. Alternatives remain collapsed initially. Older results without preference checks are explicitly unknown rather than incorrectly labeled a match. Existing mismatch explanations and departure-preference revision are preserved; grouping/filtering causes no extra provider calls.
- **My Trips:** saved requirements are labeled “Requirements saved,” not a booking confirmation. An accessible View journey button selects the existing conversation. The selected synthetic itinerary prominently shows route, departure in IST, fictional reservation type, simulated flight status and persisted monitoring-task progress. Fictional references, full itinerary, preferences and diagnostics are collapsed. Simulation/no-payment warnings remain visible.
- **Recovery Center:** ordered as What happened → Your available options → Recommended next steps → Recovery progress → collapsed evidence/technical details. Alternative-flight research, refund review and airline contact have distinct cards. Progress comes from the existing case/investigation data and does not claim airline actions or validated inference when none exists. Review-required and simulation warnings stay prominent. Full disclaimers, citations, investigation failures, consented retry and timeline remain accessible.

## Scope

Application files changed: `src/components/dashboard/FlightsPage.tsx`, `TripsPage.tsx`, `RecoveryPage.tsx`, `dashboard.module.css`. Regression coverage updated in `e2e/passenger.spec.ts` for the requested heading order, alternative comparison disclosure and a new mixed-result fixture checking unknown evidence and no extra searches.

No backend, schema, credential, provider, n8n, consent or approval behavior was modified. No dependency added. Existing passenger records were not used or reset for tests.

## Verification and screenshots

**Final verification passed:** TypeScript, ESLint, production build, 221/221 unit/integration tests and 24/24 isolated Playwright tests. The suite includes recovery heading order, collapsed alternatives, unknown preference evidence, no extra searches, security/consent, closed-tab monitoring and worker restart. Browser captures are actual rendered application screenshots at 1440px desktop and 390px mobile widths, in both themes. Flight cards use explicitly labeled **UI fixtures**, not new live fares. Trip/recovery captures use the real synthetic worker in isolated disposable storage. No live provider call is claimed for this frontend work.

| Section | Light desktop | Light mobile | Dark desktop | Dark mobile |
|---|---|---|---|---|
| Explore Flights | [Screenshot](../artifacts/passenger-usability/light-desktop-flights-fixture.png) | [Screenshot](../artifacts/passenger-usability/light-mobile-flights-fixture.png) | [Screenshot](../artifacts/passenger-usability/dark-desktop-flights-fixture.png) | [Screenshot](../artifacts/passenger-usability/dark-mobile-flights-fixture.png) |
| My Trips | [Screenshot](../artifacts/passenger-usability/light-desktop-my-trips.png) | [Screenshot](../artifacts/passenger-usability/light-mobile-my-trips.png) | [Screenshot](../artifacts/passenger-usability/dark-desktop-my-trips.png) | [Screenshot](../artifacts/passenger-usability/dark-mobile-my-trips.png) |
| Recovery Center | [Screenshot](../artifacts/passenger-usability/light-desktop-recovery-center.png) | [Screenshot](../artifacts/passenger-usability/light-mobile-recovery-center.png) | [Screenshot](../artifacts/passenger-usability/dark-desktop-recovery-center.png) | [Screenshot](../artifacts/passenger-usability/dark-mobile-recovery-center.png) |

Logs: [TypeScript, lint and unit checks](../artifacts/passenger-usability/check.log), [production build and isolated browsers](../artifacts/passenger-usability/build-and-browser.log).

To review locally, open the existing `/dashboard` and select Explore Flights, My Trips and Recovery Center. Use saved research/the existing synthetic journey where possible. The frontend rearranges existing information; it does not refresh provider data automatically or create new recovery actions.
