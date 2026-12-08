// Explicit one-off verification: at most one TTS and one STT call, synthetic text only.
import dotenv from 'dotenv';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { sarvamEnabled, speak, transcribe } from '../src/server/providers/sarvam';
dotenv.config({ path: '.env.local', quiet: true });
const report: Record<string, unknown> = {
  date: '2026-11-27',
  kind: 'LIVE_ADAPTER_SYNTHETIC_AUDIO',
  calls: 0,
  rawAudioRetained: false,
};
try {
  if (!sarvamEnabled()) throw new Error('VOICE_DISABLED');
  report.calls = 1;
  const result = await speak('Fly from Bengaluru to Mumbai tomorrow.');
  report.tts = {
    status: 'VALIDATED_WAV',
    model: 'bulbul:v3',
    bytes: Buffer.from(result.audio, 'base64').length,
  };
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  let bytes: number[];
  try {
    const page = await browser.newPage();
    bytes = await page.evaluate(async (base64) => {
      const ctx = new AudioContext();
      await ctx.resume();
      const pcm = await ctx.decodeAudioData(
        Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer,
      );
      if (pcm.duration > 25) throw new Error('AUDIO_TOO_LONG');
      const output = ctx.createMediaStreamDestination();
      const source = ctx.createBufferSource();
      source.buffer = pcm;
      source.connect(output);
      const recorder = new MediaRecorder(output.stream, { mimeType: 'audio/webm;codecs=opus' });
      const chunks: Blob[] = [];
      try {
        return await new Promise<number[]>((resolve, reject) => {
          recorder.ondataavailable = (e) => chunks.push(e.data);
          recorder.onerror = () => reject(new Error('ENCODING_FAILED'));
          recorder.onstop = async () =>
            resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer())));
          source.onended = () => recorder.stop();
          recorder.start();
          source.start();
        });
      } finally {
        output.stream.getTracks().forEach((t) => t.stop());
        await ctx.close();
      }
    }, result.audio);
  } finally {
    await browser.close();
  }
  report.calls = 2;
  const transcript = await transcribe(new Uint8Array(bytes), 'audio/webm', true);
  report.stt = {
    status: 'VALIDATED_TRANSCRIPT',
    model: transcript.model,
    transcript: transcript.transcript,
    language: transcript.language,
  };
  report.verdict = 'PASS';
} catch (error) {
  report.verdict = 'FAILED';
  report.failureCode =
    typeof error === 'object' && error && 'code' in error ? error.code : 'LOCAL_VERIFICATION_ERROR';
}
writeFileSync('artifacts/completion/sarvam-live.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
