# Policy source register

Checked links during project planning on 14 November 2026; presence of these URLs is not proof that no later amendment exists. No corpus version is automatically activated.

| Source                                                     | Initial reference                          | Intended use                                                         | Review state                                                          |
| ---------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| DGCA CAR Section 3 Series M Part IV                        | Rev. 4, 25 Jan 2023; effective 15 Feb 2023 | Cancellation §3.3, delay §3.4, extraordinary circumstances §§1.4–1.5 | Conservative educational reference summaries; full activation pending |
| DGCA CAR Section 3 Series M Part II                        | Rev. 3, 24 Feb 2026; effective 26 Mar 2026 | Refund condition review                                              | Scanned source; visual/OCR and clause review required                 |
| Ministry of Civil Aviation, Rajya Sabha answer 23 Mar 2026 | New refund/cancellation framework          | Supporting confirmation, not substitute for full CAR                 | Readable secondary official confirmation                              |

Official URLs are in the original project context and `src/server/policy-sources.ts`. Supporting answer: https://sansad.in/getFile/annex/270/AS324_rSvfQO.pdf?source=pqars

## Review and activation

1. Stop a local demo server before a CLI opens its persistent database. Run `npm run policy:fetch`. Official PDF bytes and SHA-256 are saved in ignored artifacts; a DRAFT version enters Postgres.
2. Inspect every relevant page and check the DGCA portal for amendments. Extract clause text with page/section context; independently verify scanned OCR. Never activate website prose, a search snippet, or an LLM paraphrase as law.
3. Prepare a JSON manifest with versionId, pdfPath, reviewedBy, title, official URL, revision, effectiveDate, and sections (`id`, `clause`, `body`). The file hash must match the registered PDF. Example section ID: dgca-m4-r4-3.3.
4. Run `npm run policy:ingest -- /absolute/path/reviewed.json` to save draft clauses. Long clauses are split at roughly 500 estimated tokens with 15% overlap. This is a word-based estimate, not a vendor-tokenizer guarantee.
5. Configure a free Gemini account and Pinecone index with matching embedding dimensions. After source review, run the same command with `--activate`. Indexing must succeed before activation. ACTIVE versions are immutable; register a new version for changes.
6. Explicitly supersede an old version through an owner-reviewed migration when a replacement takes effect. Do not indiscriminately choose the most recent retrieval date as the applicable legal version.

Version metadata retains the reviewing person and PDF hash. The watcher drafts changes; it never silently updates an active rule. The look-in condition checker is unactivated and not exposed as an entitlement decision. Determining working-day deadlines, medical cases, foreign-carrier applicability, and compensation amounts remains human review in v1.
