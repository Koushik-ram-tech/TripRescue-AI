'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Play, VolumeX, Volume2 } from 'lucide-react';
import styles from './dashboard.module.css';

// Speech is draft input and playback only: no decision or approval callbacks.
export function VoiceControls({
  id,
  version,
  messages,
  busy,
  onDraft,
}: {
  id: string;
  version: number;
  messages: { role: string; text: string }[];
  busy: boolean;
  onDraft: (text: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [english, setEnglish] = useState(true);
  const [phase, setPhase] = useState<
    'idle' | 'permission' | 'recording' | 'transcribing' | 'loading' | 'playing'
  >('idle');
  const [notice, setNotice] = useState('Checking voice availability…');
  const [draft, setDraft] = useState('');
  const [muted, setMuted] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const generation = useRef(0);
  const latest = messages.reduce(
    (index, message, n) => (message.role === 'assistant' ? n : index),
    -1,
  );
  function releaseMicrophone() {
    if (timer.current) clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }
  function stopPlayback() {
    generation.current++;
    request.current?.abort();
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setPhase('idle');
  }
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    fetch('/api/passenger/voice-config', { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((v) => {
        setEnabled(v.enabled === true);
        setNotice(
          v.enabled
            ? 'Voice ready. Review every transcript before sending.'
            : 'Voice is not configured. Text chat remains available.',
        );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setNotice('Voice unavailable. Text chat remains available.');
      });
    return () => {
      mounted.current = false;
      controller.abort();
      request.current?.abort();
      if (recorder.current) {
        recorder.current.onstop = null;
        if (recorder.current.state === 'recording') recorder.current.stop();
      }
      releaseMicrophone();
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);
  async function record() {
    if (phase !== 'idle' || !consent || !enabled || busy) return;
    setNotice('Requesting microphone permission…');
    setPhase('permission');
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw new Error('unsupported');
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!mime) throw new Error('unsupported');
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const rec = new MediaRecorder(media, { mimeType: mime });
      recorder.current = rec;
      const chunks: Blob[] = [];
      let size = 0;
      let tooLarge = false;
      rec.ondataavailable = (e) => {
        size += e.data.size;
        if (size > 2 * 1024 * 1024) {
          tooLarge = true;
          if (rec.state === 'recording') rec.stop();
        } else chunks.push(e.data);
      };
      rec.onerror = () => {
        rec.onstop = null;
        chunks.length = 0;
        recorder.current = null;
        releaseMicrophone();
        setPhase('idle');
        setNotice('Recording failed. Please use text or try again.');
      };
      rec.onstop = async () => {
        releaseMicrophone();
        recorder.current = null;
        if (!mounted.current) return;
        if (tooLarge || !size) {
          chunks.length = 0;
          setPhase('idle');
          setNotice('Recording empty or too large. Try a shorter request.');
          return;
        }
        setPhase('transcribing');
        setNotice('Transcribing with Sarvam…');
        const controller = new AbortController();
        request.current = controller;
        const timeout = setTimeout(() => controller.abort(), 30000);
        try {
          const response = await fetch(
            `/api/passenger/voice-transcribe?conversationId=${encodeURIComponent(id)}&english=${english ? '1' : '0'}`,
            {
              method: 'POST',
              headers: { 'content-type': mime, 'x-voice-consent': '1' },
              body: new Blob(chunks, { type: mime }),
              signal: controller.signal,
            },
          );
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || 'Transcription failed. Use text chat.');
          if (
            typeof result.transcript !== 'string' ||
            !result.transcript.trim() ||
            result.transcript.length > 1200
          )
            throw new Error('No usable transcript. Try again or type.');
          if (mounted.current) {
            setDraft(result.transcript);
            setNotice(
              english
                ? 'English transcript / translation ready. Edit before using it.'
                : 'Original-language transcript ready. Edit before using it.',
            );
          }
        } catch (e) {
          if (mounted.current)
            setNotice(
              e instanceof Error && e.name !== 'AbortError'
                ? e.message
                : 'Speech timed out. Text chat still works.',
            );
        } finally {
          chunks.length = 0;
          clearTimeout(timeout);
          if (mounted.current) setPhase('idle');
        }
      };
      rec.start(250);
      setPhase('recording');
      setNotice('Recording · maximum 25 seconds. Press Stop recording when finished.');
      timer.current = setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 25000);
    } catch (e) {
      releaseMicrophone();
      setPhase('idle');
      setNotice(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone permission denied. You can still type your request.'
          : 'Microphone unavailable or unsupported. You can still type your request.',
      );
    }
  }
  async function play() {
    if (muted || phase !== 'idle' || !consent || !enabled || busy || latest < 0) return;
    stopPlayback();
    const own = ++generation.current;
    setPhase('loading');
    setNotice('Preparing Sarvam playback…');
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch('/api/passenger/voice-speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-voice-consent': '1' },
        body: JSON.stringify({ id, version, index: latest }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Playback unavailable.');
      if (!mounted.current || own !== generation.current) return;
      const bytes = Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0));
      url.current = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      const player = new Audio(url.current);
      audio.current = player;
      player.onended = () => {
        stopPlayback();
        setNotice('Playback finished.');
      };
      player.onerror = () => {
        stopPlayback();
        setNotice('Playback failed. Read the response in chat.');
      };
      await player.play();
      if (mounted.current && own === generation.current) {
        setPhase('playing');
        setNotice('Speaking the latest saved assistant response.');
      }
    } catch (e) {
      if (mounted.current && own === generation.current) {
        stopPlayback();
        setNotice(
          e instanceof Error && e.name !== 'AbortError'
            ? e.message
            : 'Speech timed out. Read the response in chat.',
        );
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  return (
    <section
      aria-label="Voice assistant"
      style={{ padding: '12px 20px', borderTop: '1px solid var(--line)', color: 'var(--ink)' }}
    >
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className={styles.buttonGhost}
          disabled={!enabled || !consent || busy || phase !== 'idle'}
          onClick={record}
        >
          <Mic size={17} aria-hidden="true" /> Start recording
        </button>
        {phase === 'recording' && (
          <button
            type="button"
            className={styles.buttonPrimary}
            onClick={() => recorder.current?.stop()}
          >
            <Square size={16} aria-hidden="true" /> Stop recording
          </button>
        )}
        <button
          type="button"
          className={styles.buttonGhost}
          disabled={!enabled || !consent || muted || busy || phase !== 'idle' || latest < 0}
          onClick={play}
        >
          <Play size={16} aria-hidden="true" /> Play assistant response
        </button>
        {(phase === 'playing' || phase === 'loading') && (
          <button type="button" className={styles.buttonGhost} onClick={stopPlayback}>
            <Square size={16} aria-hidden="true" /> Stop playback
          </button>
        )}
        <button
          type="button"
          className={styles.buttonGhost}
          aria-pressed={muted}
          onClick={() => {
            setMuted(!muted);
            if (!muted && (phase === 'playing' || phase === 'loading')) stopPlayback();
          }}
        >
          {muted ? (
            <VolumeX size={16} aria-hidden="true" />
          ) : (
            <Volume2 size={16} aria-hidden="true" />
          )}
          {muted ? 'Unmute voice' : 'Mute voice'}
        </button>
      </div>
      <label style={{ display: 'block', fontSize: 12, marginTop: 8 }}>
        <input
          type="checkbox"
          checked={consent}
          disabled={phase !== 'idle'}
          onChange={(e) => setConsent(e.target.checked)}
        />{' '}
        I agree to send this recording or selected reply to Sarvam for speech processing. Use
        fictional travel details only.
      </label>
      <label style={{ display: 'block', fontSize: 12, marginTop: 6 }}>
        <input
          type="checkbox"
          checked={english}
          disabled={phase !== 'idle'}
          onChange={(e) => setEnglish(e.target.checked)}
        />{' '}
        Return an English transcript / translation for the travel assistant
      </label>
      <p className={styles.chatHint}>
        English and supported Indian-language speech · Audio is not saved by TripRescue · Playback
        reads replies, without translation · Voice never approves actions
      </p>
      <p role="log" aria-live="polite" style={{ fontSize: 12 }}>
        {notice}
      </p>
      {draft && (
        <div>
          <label htmlFor="voice-transcript">Recognized transcript — edit before sending</label>
          <textarea
            id="voice-transcript"
            className={styles.chatTextarea}
            rows={3}
            maxLength={1200}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            type="button"
            className={styles.buttonGhost}
            disabled={busy || !draft.trim() || phase !== 'idle'}
            onClick={() => {
              onDraft(draft.trim());
              setDraft('');
              setNotice('Draft placed in the composer. Review it and press Send travel request.');
            }}
          >
            Use transcript in composer
          </button>
          <button type="button" className={styles.buttonGhost} onClick={() => setDraft('')}>
            Discard transcript
          </button>
        </div>
      )}
    </section>
  );
}
