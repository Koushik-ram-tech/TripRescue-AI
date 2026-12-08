import { test, expect, type Page } from '@playwright/test';
async function setup(page: Page, denied = false) {
  await page.route('**/api/passenger/voice-config', (r) => r.fulfill({ json: { enabled: true } }));
  await page.addInitScript(
    ({ denied }) => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: async () => {
          if (denied) throw new DOMException('denied', 'NotAllowedError');
          return { getTracks: () => [{ stop: () => {} }] };
        },
      });
      class Recorder {
        static isTypeSupported() {
          return true;
        }
        state = 'inactive';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({
            data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: 'audio/webm' }),
          });
          this.onstop?.();
        }
      }
      Object.defineProperty(window, 'MediaRecorder', { value: Recorder });
      class FakeAudio {
        onended = null;
        onerror = null;
        async play() {}
        pause() {}
      }
      Object.defineProperty(window, 'Audio', { value: FakeAudio });
    },
    { denied },
  );
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  await expect(page.getByRole('region', { name: 'Voice assistant' })).toBeVisible();
  await page.getByLabel('I agree to send this recording', { exact: false }).check();
}
test('voice fixture produces an editable draft, uses existing chat, and requires separate confirmation', async ({
  page,
}) => {
  await setup(page);
  let messages = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/passenger/message')) messages++;
  });
  await page.route('**/api/passenger/voice-transcribe?**', (r) =>
    r.fulfill({ json: { transcript: 'from Bengaluru to Mumbai tomorrow', mode: 'translate' } }),
  );
  await page.getByRole('button', { name: 'Start recording', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Stop recording', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await page.getByLabel('Recognized transcript').fill('from Bengaluru to Delhi tomorrow');
  expect(messages).toBe(0);
  await page
    .getByRole('region', { name: 'Voice assistant' })
    .screenshot({ path: 'artifacts/voice/transcript-fixture.png' });
  await page.getByRole('button', { name: 'Use transcript in composer' }).click();
  expect(messages).toBe(0);
  await expect(page.getByLabel('Your travel request or correction')).toHaveValue(
    'from Bengaluru to Delhi tomorrow',
  );
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await expect(page.getByRole('region', { name: 'Interpreted travel requirements' })).toContainText(
    'DEL',
  );
  await expect(
    page.getByRole('button', { name: 'Confirm travel requirements', exact: true }),
  ).toBeEnabled();
  expect(messages).toBe(1);
  let plays = 0;
  await page.route('**/api/passenger/voice-speak', (r) => {
    plays++;
    return r.fulfill({
      json: { audio: Buffer.from('RIFF0000WAVEdata').toString('base64'), mime: 'audio/wav' },
    });
  });
  await page.getByRole('button', { name: 'Play assistant response' }).click();
  await expect(page.getByRole('button', { name: 'Stop playback' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop playback' }).click();
  await page.getByRole('button', { name: 'Mute voice', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play assistant response' })).toBeDisabled();
  expect(plays).toBe(1);
  await page.getByRole('button', { name: 'Unmute voice', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play assistant response' })).toBeEnabled();
});
test('denied microphone permission leaves ordinary text input available', async ({ page }) => {
  await setup(page, true);
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await expect(page.getByText('Microphone permission denied.', { exact: false })).toBeVisible();
  await page.getByLabel('Your travel request or correction').fill('from BLR to BOM tomorrow');
  await expect(page.getByRole('button', { name: 'Send travel request' })).toBeEnabled();
});
test('transcription failures retain typed drafts and playback failures remain explicit', async ({
  page,
}) => {
  await setup(page);
  await page.getByLabel('Your travel request or correction').fill('Keep my typed draft');
  await page.route('**/api/passenger/voice-transcribe?**', (r) =>
    r.fulfill({
      status: 503,
      json: { error: 'Sarvam is rate limited. Try again later or use text.' },
    }),
  );
  await page.getByRole('button', { name: 'Start recording', exact: true }).click();
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  await expect(page.getByText('Sarvam is rate limited.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Your travel request or correction')).toHaveValue(
    'Keep my typed draft',
  );
  await page.getByLabel('Your travel request or correction').fill('from BLR to BOM tomorrow');
  await page.getByRole('button', { name: 'Send travel request' }).click();
  await page.route('**/api/passenger/voice-speak', (r) =>
    r.fulfill({ status: 503, json: { error: 'Speech unavailable. Read the response in chat.' } }),
  );
  await page.getByRole('button', { name: 'Play assistant response' }).click();
  await expect(page.getByText('Speech unavailable.', { exact: false })).toBeVisible();
});
test('disabled provider, unauthenticated voice and cross-origin requests fail safely', async ({
  page,
  request,
  baseURL,
}) => {
  expect(
    (
      await request.post('/api/passenger/voice-speak', {
        data: {},
        headers: { origin: 'http://evil.invalid' },
      })
    ).status(),
  ).toBe(403);
  const origin = new URL(baseURL!).origin;
  expect(
    (await request.post('/api/passenger/voice-speak', { data: {}, headers: { origin } })).status(),
  ).toBe(401);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Start private demo' }).click();
  await expect(page.getByText('Voice is not configured.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start recording', exact: true })).toBeDisabled();
});
