import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/** Longest recording (the server accepts up to 45 s). */
const MAX_SECONDS = 40;

/** Small speech recording (mono, low bit rate) so it uploads fast on slow mobile data. */
const SPEECH_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000 };

async function toBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export type VoiceState = 'idle' | 'recording' | 'working';
export type VoiceError = 'mic_denied' | 'failed' | 'offline' | { message: string };

/**
 * Tap once to start speaking, tap again to stop. The words come back as text
 * and are sent like a typed question. The recording itself is not kept.
 */
export function useVoice(bookId: string | null, uiLang: string, onText: (text: string) => void) {
  const recorder = useAudioRecorder(SPEECH_OPTIONS);
  const [state, setState] = useState<VoiceState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<VoiceError | null>(null);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const stop = useCallback(async () => {
    clearTimer();
    if (!recorder.isRecording && state !== 'recording') return;
    setState('working');
    try {
      await recorder.stop();
      const uri = recorder.uri;
      const secs = Math.max(1, Math.round((Date.now() - started.current) / 1000));
      if (!uri || secs < 1) throw new Error('no recording');
      const audio = await toBase64(uri);
      const r = await api.transcribe({ bookId: bookId ?? '', audio, seconds: secs, uiLang });
      const text = r.text.trim();
      if (text) onText(text);
      else setError('failed');
    } catch (e) {
      if (e instanceof ApiError && typeof e.body.message === 'string') setError({ message: e.body.message });
      else setError(e instanceof ApiError && e.kind === 'offline' ? 'offline' : 'failed');
    } finally {
      setState('idle');
      setSeconds(0);
    }
  }, [recorder, state, bookId, uiLang, onText]);

  const start = useCallback(async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError('mic_denied');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      started.current = Date.now();
      setSeconds(0);
      setState('recording');
      timer.current = setInterval(() => {
        const s = Math.round((Date.now() - started.current) / 1000);
        setSeconds(s);
        if (s >= MAX_SECONDS) void stopRef.current();
      }, 500);
    } catch {
      setError('failed');
      setState('idle');
    }
  }, [recorder]);

  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => clearTimer(), []);

  return { state, seconds, error, clearError: () => setError(null), start, stop };
}
