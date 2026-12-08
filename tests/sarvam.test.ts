import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  AUDIO_LIMIT,
  sarvamEnabled,
  speak,
  transcribe,
  validateAudio,
} from '../src/server/providers/sarvam';
const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0]);
beforeEach(() => {
  vi.stubEnv('SARVAM_API_KEY', 'fixture-secret');
  vi.stubEnv('SARVAM_FREE_CREDITS_CONFIRMED', '1');
});
afterEach(() => vi.unstubAllEnvs());
it('never calls the provider without explicit free-credit confirmation', async () => {
  vi.stubEnv('SARVAM_FREE_CREDITS_CONFIRMED', '0');
  expect(sarvamEnabled()).toBe(false);
  const f = vi.fn();
  await expect(transcribe(webm, 'audio/webm', true, f)).rejects.toMatchObject({
    code: 'VOICE_DISABLED',
  });
  expect(f).not.toHaveBeenCalled();
});
it('sends short audio using Saaras v4 and validates translated multilingual input', async () => {
  const f = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      Response.json({ transcript: 'Fly from Bengaluru to Delhi tomorrow', language_code: 'kn-IN' }),
    );
  expect(await transcribe(webm, 'audio/webm;codecs=opus', true, f)).toMatchObject({
    language: 'kn-IN',
    mode: 'translate',
    model: 'saaras:v4',
  });
  const options = f.mock.calls[0][1]!;
  expect(options.headers).toMatchObject({ 'api-subscription-key': 'fixture-secret' });
  const form = options.body as FormData;
  expect(form.get('mode')).toBe('translate');
  expect(form.get('model')).toBe('saaras:v4');
  expect(options.signal).toBeDefined();
});
it('retains native-language transcripts when requested', async () => {
  const f = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ transcript: 'दिल्ली जाना है', language_code: 'hi-IN' }));
  expect((await transcribe(webm, 'audio/webm', false, f)).transcript).toBe('दिल्ली जाना है');
  expect((f.mock.calls[0][1]!.body as FormData).get('mode')).toBe('transcribe');
});
it.each([new Uint8Array(), new Uint8Array(AUDIO_LIMIT + 1), new TextEncoder().encode('<script>')])(
  'rejects empty, oversized or forged audio before provider work',
  async (bytes) => {
    const f = vi.fn();
    await expect(transcribe(bytes, 'audio/webm', true, f)).rejects.toMatchObject({
      code: 'INVALID_AUDIO',
    });
    expect(f).not.toHaveBeenCalled();
  },
);
it('accepts only supported containers and matching signatures', () => {
  expect(() => validateAudio(webm, 'text/html')).toThrow();
  expect(validateAudio(new TextEncoder().encode('OggSxxxx'), 'audio/ogg')).toBe('audio/ogg');
});
it.each([402, 429, 401, 500])(
  'sanitizes provider HTTP %i errors without retrying',
  async (status) => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('secret confidential response', { status }));
    await expect(transcribe(webm, 'audio/webm', true, f)).rejects.toMatchObject({
      code: `SARVAM_HTTP_${status}`,
    });
    expect(f).toHaveBeenCalledTimes(1);
  },
);
it.each([{ transcript: '' }, { transcript: 'a'.repeat(1201) }, { unexpected: true }])(
  'rejects unusable transcripts',
  async (body) => {
    await expect(
      transcribe(webm, 'audio/webm', true, vi.fn().mockResolvedValue(Response.json(body))),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSCRIPT' });
  },
);
it('sanitizes timeouts and malformed JSON', async () => {
  await expect(
    transcribe(
      webm,
      'audio/webm',
      true,
      vi.fn().mockRejectedValue(new DOMException('private', 'TimeoutError')),
    ),
  ).rejects.toMatchObject({ code: 'SARVAM_UNAVAILABLE' });
  await expect(
    transcribe(webm, 'audio/webm', true, vi.fn().mockResolvedValue(new Response('invalid'))),
  ).rejects.toMatchObject({ code: 'SARVAM_UNAVAILABLE' });
});
it('validates WAV playback using a fixed voice with no generated decision', async () => {
  const wav = Buffer.from('RIFF0000WAVEdata').toString('base64');
  const f = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ audios: [wav] }));
  expect(await speak('Please review your travel date.', f)).toEqual({
    audio: wav,
    mime: 'audio/wav',
  });
  expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toMatchObject({
    model: 'bulbul:v3',
    speaker: 'shubh',
    language_code: 'en-IN',
  });
});
it('rejects malformed audio, oversized responses and overlong speech', async () => {
  await expect(
    speak(
      'hello',
      vi
        .fn()
        .mockResolvedValue(Response.json({ audios: [Buffer.from('not wav').toString('base64')] })),
    ),
  ).rejects.toMatchObject({ code: 'INVALID_SPEECH_AUDIO' });
  await expect(
    speak('hello', vi.fn().mockResolvedValue(new Response('x'.repeat(4 * 1024 * 1024 + 1)))),
  ).rejects.toMatchObject({ code: 'BODY_TOO_LARGE' });
  const f = vi.fn();
  await expect(speak('x'.repeat(1201), f)).rejects.toMatchObject({ code: 'INVALID_SPEECH_TEXT' });
  expect(f).not.toHaveBeenCalled();
});
