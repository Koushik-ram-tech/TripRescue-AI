import { z } from 'zod';
import { AppError } from '../../lib/types';
import { readLimited } from '../http';
import { reserve } from '../budgets';
import type { Database } from '../db';

export const AUDIO_LIMIT = 2 * 1024 * 1024;
export function sarvamEnabled() {
  return (
    Boolean(process.env.SARVAM_API_KEY?.trim()) && process.env.SARVAM_FREE_CREDITS_CONFIRMED === '1'
  );
}
export function requireSarvam() {
  if (!sarvamEnabled())
    throw new AppError(
      'VOICE_DISABLED',
      'Voice is unavailable until Sarvam credentials and unused free credits are verified. Text chat still works.',
      503,
    );
}
export async function reserveVoice(db: Database) {
  try {
    await reserve(db, 'sarvam-voice', 20, 'free-credit-mvp');
  } catch (error) {
    if (error instanceof AppError && error.code === 'QUOTA_EXHAUSTED')
      throw new AppError(
        'QUOTA_EXHAUSTED',
        'Voice demo request cap reached. Continue with text; there is no automatic reset or paid fallback.',
        429,
      );
    throw error;
  }
}
export function validateAudio(bytes: Uint8Array, mime: string) {
  const type = mime.split(';')[0].trim();
  const hex = Buffer.from(bytes.subarray(0, 4)).toString('hex');
  const valid =
    (type === 'audio/webm' && hex === '1a45dfa3') ||
    (type === 'audio/ogg' && hex === '4f676753') ||
    (type === 'audio/mp4' && Buffer.from(bytes.subarray(4, 8)).toString() === 'ftyp');
  if (!bytes.length || bytes.length > AUDIO_LIMIT || !valid)
    throw new AppError(
      'INVALID_AUDIO',
      'Use a short WebM, Ogg or MP4 microphone recording (maximum 2 MiB).',
      400,
    );
  return type;
}
async function call(path: string, body: FormData | string, fetcher: typeof fetch) {
  requireSarvam();
  try {
    const response = await fetcher(`https://api.sarvam.ai/${path}`, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        'api-subscription-key': process.env.SARVAM_API_KEY!,
        ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}),
      },
      body,
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new AppError(
        `SARVAM_HTTP_${response.status}`,
        response.status === 402
          ? 'Sarvam free credits are exhausted. Continue with text; no paid fallback is enabled.'
          : response.status === 429
            ? 'Sarvam is rate limited. Try again later or use text.'
            : 'Sarvam speech is unavailable. Continue with text.',
        503,
      );
    }
    // Bound response allocation as well as upload; timeout covers body consumption.
    const bytes = await readLimited(
      new Request('http://local/response', {
        method: 'POST',
        body: response.body,
        duplex: 'half',
      } as RequestInit),
      4 * 1024 * 1024,
    );
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      'SARVAM_UNAVAILABLE',
      'Sarvam speech did not return a usable response. Continue with text.',
      503,
    );
  }
}
export async function transcribe(
  bytes: Uint8Array,
  mime: string,
  english: boolean,
  fetcher: typeof fetch = fetch,
) {
  const type = validateAudio(bytes, mime);
  const form = new FormData();
  form.set(
    'file',
    new Blob([new Uint8Array(bytes)], { type }),
    `voice.${type === 'audio/mp4' ? 'mp4' : type === 'audio/ogg' ? 'ogg' : 'webm'}`,
  );
  form.set('model', 'saaras:v4');
  form.set('mode', english ? 'translate' : 'transcribe');
  const parsed = z
    .object({
      transcript: z.string().trim().min(1).max(1200),
      language_code: z.string().nullable().optional(),
    })
    .safeParse(await call('speech-to-text', form, fetcher));
  if (!parsed.success)
    throw new AppError(
      'INVALID_TRANSCRIPT',
      'No usable transcript was returned. Try a shorter recording or type your request.',
      502,
    );
  return {
    transcript: parsed.data.transcript,
    language: parsed.data.language_code,
    mode: english ? 'translate' : 'transcribe',
    provider: 'SARVAM',
    model: 'saaras:v4',
  };
}
export async function speak(text: string, fetcher: typeof fetch = fetch) {
  if (!text.trim() || text.length > 1200)
    throw new AppError(
      'INVALID_SPEECH_TEXT',
      'This response cannot be spoken. Read it in chat.',
      400,
    );
  const parsed = z
    .object({
      audios: z
        .array(
          z
            .string()
            .min(1)
            .max(4 * 1024 * 1024)
            .regex(/^[A-Za-z0-9+/]+={0,2}$/),
        )
        .length(1),
    })
    .safeParse(
      await call(
        'text-to-speech',
        JSON.stringify({
          text,
          language_code: 'en-IN',
          model: 'bulbul:v3',
          speaker: 'shubh',
          output_audio_codec: 'wav',
          speech_sample_rate: 22050,
        }),
        fetcher,
      ),
    );
  if (!parsed.success)
    throw new AppError(
      'INVALID_SPEECH_AUDIO',
      'Speech playback is unavailable. Read the response in chat.',
      502,
    );
  const audio = Buffer.from(parsed.data.audios[0], 'base64');
  if (audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE')
    throw new AppError(
      'INVALID_SPEECH_AUDIO',
      'Speech playback is unavailable. Read the response in chat.',
      502,
    );
  return { audio: audio.toString('base64'), mime: 'audio/wav' };
}
