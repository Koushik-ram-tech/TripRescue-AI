# Evaluation integrity

`cases.json` contains 50 authored condition-regression questions with explicit expected outcomes. Human review is pending. `npm run eval` reports deterministic condition accuracy, not RAG grounded accuracy. It never marks the faculty grounding gate passed.

For the release benchmark, a domain reviewer must verify questions, applicable clause IDs, source versions, abstention expectations, and criticality. Add open-ended questions for cancellation/notice conditions, delay facilities, OTA/refund applicability, extraordinary causes, conflicting sources, and prompt injection. Run against the configured reviewed corpus and free provider accounts. Record answer, cited IDs, retrieval evidence, model/prompt versions, tokens, latency, and independent reviewer judgment. Count unsupported claims or wrong applicability as failures; do not remove difficult questions after seeing results. Required accuracy is strictly greater than 90%; 45/50 is insufficient. No critical question may invent an entitlement or citation.

Keep the condition suite, retrieval evaluation, and real user pilot measurements separate. None is a substitute for the others.
