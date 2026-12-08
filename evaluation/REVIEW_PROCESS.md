# Independent source and answer review

The 50 scenarios are a proposed evaluation set, not human-reviewed ground truth. `recovery-reference-review.json` deliberately contains null reference answers and reviewer fields. Do not populate them with generated answers and then report human accuracy.

1. A human reviewer examines each original PDF/web snapshot, hash, page, extracted clause boundaries and OCR text. Record identity, review date, authoritative amendment/current-version search and applicability limits in a separate signed review record. No source is automatically ACTIVE.
2. Independently of model outputs, write reference answers and exact source IDs for each scenario. Record required exceptions, missing facts and when abstention is appropriate. A second reviewer resolves ambiguous/boundary cases.
3. Freeze this dataset and record its hash before model evaluation. Score claim-level factual grounding and applicability against reviewed references, not citation existence alone. Record correct abstentions and inappropriate refusals separately; report numerators, denominators, provider failures and evaluated scenario count.
4. `node --import tsx scripts/evaluate-recovery.ts` measures only local retrieval coverage and actual smoke-run citation validity. It does not supply the missing legal/factual or refusal ground truth. The >90% faculty gate remains unmet until the independent review and full model evaluation are completed.

Snapshot sources remain unreviewed. Refund OCR clause labels e/j/l were visually corrected by the coding agent against the scanned pages; that is not a human legal review. AirSewa's snapshot date is not a regulatory effective date. Later amendments/current portal operation have not been comprehensively certified.
