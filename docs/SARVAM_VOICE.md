# Sarvam voice MVP

## Scope and account status

Voice is an optional input/output layer around the existing passenger assistant. It does not create another reasoning engine, approve requirements, search automatically or authorize bookings, payments, refunds or communications. Text chat, the approved palette, light/dark modes and the recovery/n8n infrastructure are preserved. No database migrations, new dependencies or `.env.local` changes were required.

At implementation time, `SARVAM_API_KEY` and `SARVAM_FREE_CREDITS_CONFIRMED` were absent. **No live Sarvam calls were made.** Acoustic accuracy, latency, real account model access and actual speaker quality remain unverified. No account was registered and no credits or paid service were activated.

Official documentation inspected on 24 November 2026:

- [STT REST](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api): multipart `/speech-to-text`, `api-subscription-key` authentication, Saaras v4, 30-second maximum. This UI stops at 25 seconds; the provider also validates duration/container integrity.
- [Language support](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/specify-language-codes): English and 22 Indian languages, including Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali and Gujarati. This MVP uses automatic language detection. Documentation support is not a claim of locally verified recognition quality.
- [TTS REST](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api): `/text-to-speech`, base64 WAV response. We explicitly use supported `bulbul:v3`, `shubh`, `en-IN`; assistant replies remain English, without a separate translation engine. The newer v4 Flash also exists; the MVP pins the documented v3 voice contract.
- [Pricing and credits](https://docs.sarvam.ai/api/getting-started/pricing): ₹100 signup credits for verified accounts, not a recurring free tier. Listed pay-as-you-go prices are ₹0.49/minute STT and ₹3/1,000 characters Bulbul v3, excluding GST. Credits are shared with other Sarvam API usage. Exhaustion returns 402; rate limiting returns 429. Verify actual remaining balance in your account before enabling; this application cannot infer it from a key.

## User experience

1. Start or reopen a private fictional traveler conversation in AI Assistant.
2. Consent to sending the recording/selected reply to Sarvam. This is separate from the browser's microphone permission.
3. Press **Start recording** (keyboard accessible), permit microphone access, then **Stop recording**. There is no background listening. Recording also stops automatically after 25 seconds.
4. Default mode returns an English transcript/translation so the existing English local fallback can understand Indian-language speech. Uncheck that option to retain original-language text. The local parser's language limitations remain; native text recognition does not guarantee intent extraction.
5. Edit **Recognized transcript**, choose **Use transcript in composer**, review again, then press the existing **Send travel request**. Nothing is submitted or approved merely by speaking or stopping the recorder. A typed draft remains intact until you explicitly replace it using the transcript.
6. Use the normal travel-requirement confirmation and research actions. Voice cannot invoke these controls.
7. Press **Play assistant response** to hear the latest saved assistant message (up to 1,200 characters). **Stop playback** cancels local playback/pending download. **Mute voice** stops playback and blocks additional playback calls until unmuted. Playback is opt-in, never automatic.

If permissions, recording formats, transcription, playback, quota or provider availability fail, the interface explains the problem and retains ordinary text chat. Switching journeys/unmounting releases the microphone, aborts pending requests and discards unsent voice drafts/playback. No raw audio is written to the database, filesystem or browser storage. Audio is temporarily held in memory and transmitted to Sarvam on stop with consent; Sarvam's own data handling is external to this application's retention controls. Only an explicitly sent transcript enters normal conversation storage.

## Implementation and controls

- `src/components/dashboard/VoiceControls.tsx`: compact controls using existing theme/button styles, MediaRecorder, bounded recording, editable transcript, user-triggered playback, mute/stop, cleanup and accessible live announcements.
- `src/components/dashboard/AssistantPage.tsx`: embeds controls keyed to the current conversation; passes accepted draft to existing composer. Existing `onSend`/`onConfirm` logic is unchanged.
- `src/server/providers/sarvam.ts`: server-side provider adapter, fixed hosts/models, schema checks, header credentials, 25-second upstream timeout, no automatic retry/redirect, sanitized errors. Upload limit 2 MiB; WebM/Ogg/MP4 MIME and signature checks; response limit 4 MiB; transcript/TTS text limit 1,200 characters; WAV output check.
- `src/app/api/passenger/[...path]/route.ts`: adds authenticated `GET voice-config`, `POST voice-transcribe`, `POST voice-speak`. Existing loopback, session, same-origin, RLS and ownership controls apply. Speech requires explicit consent header. Playback receives conversation ID/version/message index, not arbitrary client-supplied speech; only an owned saved assistant message is transmitted.
- Existing durable quota tables enforce six voice requests/minute/passenger and a shared **20-attempt lifetime demo cap** (`sarvam-voice`, `free-credit-mvp`). Failed external attempts also consume the conservative cap. It never automatically resets or purchases credit. It is not an account-balance API or a promise that other account usage is covered.
- `.env.example`: documents two optional variables. `scripts/test-isolated.mjs`: removes Sarvam variables as well as other provider credentials from isolated builds/tests.
- `tests/sarvam.test.ts`, `tests/voice-route.test.ts`, `e2e/voice.spec.ts`: provider contract/error fixtures, database-backed authorization/quota regression tests, browser microphone/transcript/playback fixtures.

All speech routes are read-only with respect to conversations, bookings and recovery cases. Only existing rate/quota counters change. The microphone does not send an approval token or create booking authorization.

## Local setup (account step still required)

Use an existing verified Sarvam account to obtain an API key and inspect its actual free-credit balance. Do not purchase credits, enable billing or treat signup credits as an ongoing free service. Keep the key out of chat, source control and all `NEXT_PUBLIC_` variables.

After confirming unused free credits and no paid usage, add these locally to the existing `.env.local` without replacing any other settings:

```dotenv
SARVAM_API_KEY=your_server_only_key
SARVAM_FREE_CREDITS_CONFIRMED=1
```

Restart the existing application once (do not run two instances against `.triprescue/db`):

```sh
cd /path/to/TripRescue
npm run dev
```

Open `http://127.0.0.1:3000/dashboard`, then follow the steps above. Use fictional travel details such as “Bengaluru to Mumbai tomorrow morning.” Verify the actual transcription before submitting. Disabling the credit-confirmation flag disables voice without disabling text chat. Account/provider permission and sufficient remaining free balance are prerequisites for real speech verification. Do not reset the existing database to reset the voice cap.

## Verification

Final results: **TypeScript passed; ESLint passed without warnings; 221/221 unit/integration tests across 18 files passed; production build passed; 23/23 isolated Playwright tests passed.** This adds 20 unit/integration tests and 4 browser tests to the previous 201/19 baseline. Keyboard operation, microphone permission denial, transcript editing, separate confirmation, playback stop/mute and provider fallback are covered. Existing theme/mobile, tenant-isolation, closed-tab monitoring and worker-restart tests remain passing.

The first sandboxed build could not resolve Google Fonts. The authorized isolated build with network access fetched the existing fonts and passed; no font or frontend redesign was made. The final suite used disposable workspace `triprescue-stage1-pjFzvp`.

Evidence: [check log](../artifacts/voice/check.log), [build and browser log](../artifacts/voice/build-and-browser.log), [actual UI screenshot using a transcript fixture](../artifacts/voice/transcript-fixture.png).

**Live Sarvam verification: not performed — missing key and verified free-credit balance.** All Sarvam responses/audio/permissions used in automation are explicit fixtures. Existing closed-tab monitoring and worker-restart regression tests run against the real synthetic backend in disposable storage, not the user's database. No real provider calls or new live n8n execution are claimed for this voice change.

## Follow-up live verification — 27 November 2026

The account/key configuration is now present with free-credit confirmation. Two live adapter calls succeeded using synthetic English audio: Bulbul v3 produced validated WAV, then Saaras v4 transcribed “Fly from Bengaluru to Mumbai tomorrow.” This supersedes the earlier missing-key status only; human microphone input, multilingual accuracy and audible playback are still not live-certified. No paid service was activated, no credits purchased and no raw audio retained. Full results: [PROJECT_COMPLETION.md](../PROJECT_COMPLETION.md) and [sanitized live evidence](../artifacts/completion/sarvam-live.json).
