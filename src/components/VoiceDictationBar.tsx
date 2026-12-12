import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { VESPER_BOUNCE_SPRING, VESPER_EASE } from '../utils/motion';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

interface VoiceDictationBarProps {
  onCancel: () => void;
  onComplete: (transcript: string) => void;
  onError: (message: string) => void;
}

const BAR_COUNT = 26;

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function VoiceDictationBar({
  onCancel,
  onComplete,
  onError,
}: VoiceDictationBarProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const finalTextRef = useRef('');
  const interimTextRef = useRef('');
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const closingRef = useRef(false);
  const onCancelRef = useRef(onCancel);
  const onErrorRef = useRef(onError);
  onCancelRef.current = onCancel;
  onErrorRef.current = onError;

  const cleanupMedia = () => {
    closingRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 200);

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      cleanupMedia();
      onErrorRef.current('Voice dictation is not supported in this browser.');
      onCancelRef.current();
      return () => window.clearInterval(timer);
    }

    // Start live SpeechRecognition
    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript ?? '';
          if (result?.isFinal) {
            finalChunk += text;
          } else {
            interimChunk += text;
          }
        }
        finalTextRef.current = finalChunk.trim();
        interimTextRef.current = interimChunk.trim();
      };

      recognition.onerror = (evt) => {
        if (closingRef.current) return;
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          cleanupMedia();
          onErrorRef.current('Microphone access was denied. Enable mic permission to use voice input.');
          onCancelRef.current();
        }
      };

      recognition.onend = () => {
        // Auto-restart while the user hasn't hit Stop/Cancel (handles Chrome's 60s pause limit)
        if (!closingRef.current && recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch {
            // Ignore restart race
          }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      cleanupMedia();
      onErrorRef.current('Could not start voice dictation.');
      onCancelRef.current();
      return () => window.clearInterval(timer);
    }

    // Start real-time Web Audio AnalyserNode waveform (60fps direct bar transforms)
    let cancelled = false;
    const startAudioMeter = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled || closingRef.current) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);

        const bins = new Uint8Array(analyser.frequencyBinCount);

        const renderFrame = (now: number) => {
          if (cancelled || closingRef.current) return;
          analyser.getByteFrequencyData(bins);

          // Mirror symmetrical spectrum from center outward for responsive vocal visualizer
          const half = Math.floor(BAR_COUNT / 2);
          for (let i = 0; i < BAR_COUNT; i++) {
            const bar = barRefs.current[i];
            if (!bar) continue;
            const distFromCenter = Math.abs(i - half);
            const binIdx = Math.min(bins.length - 1, Math.floor((distFromCenter / half) * 14) + 1);
            const rawLevel = (bins[binIdx] ?? 0) / 255;
            const quietFloor = 0.08;
            const amplitude = Math.min(1, Math.max(quietFloor, rawLevel * 1.9));
            bar.style.transform = `scaleY(${amplitude.toFixed(3)})`;
            bar.style.opacity = (0.35 + amplitude * 0.65).toFixed(2);
          }
          rafRef.current = requestAnimationFrame(renderFrame);
        };
        rafRef.current = requestAnimationFrame(renderFrame);
      } catch {
        // Mobile Chrome/Safari may exclusively lock mic to SpeechRecognition; react only when words arrive
        const renderFallback = (now: number) => {
          if (cancelled || closingRef.current) return;
          for (let i = 0; i < BAR_COUNT; i++) {
            const bar = barRefs.current[i];
            if (!bar) continue;
            const speaking = Boolean(interimTextRef.current);
            const wave = speaking
              ? 0.25 + 0.55 * Math.abs(Math.sin(now * 0.011 + i * 0.6))
              : 0.1;
            bar.style.transform = `scaleY(${wave.toFixed(3)})`;
            bar.style.opacity = speaking ? '0.9' : '0.4';
          }
          rafRef.current = requestAnimationFrame(renderFallback);
        };
        rafRef.current = requestAnimationFrame(renderFallback);
      }
    };

    void startAudioMeter();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      cleanupMedia();
    };
  }, []);

  const handleStopAndTranscribe = () => {
    const combined = [finalTextRef.current, interimTextRef.current]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    cleanupMedia();
    onComplete(combined);
  };

  const handleCancelClick = () => {
    cleanupMedia();
    onCancel();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2, ease: VESPER_EASE }}
      className="flex items-center gap-2.5"
    >
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.9 }}
        transition={VESPER_BOUNCE_SPRING}
        onClick={handleCancelClick}
        aria-label="Cancel voice recording"
        title="Cancel"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] text-[#4A4361] dark:text-[#D5CEE8] hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </motion.button>

      <div
        aria-label="Live microphone waveform"
        className="flex-1 h-11 px-3 rounded-2xl bg-black/[0.035] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.08] flex items-center gap-2.5 overflow-hidden"
      >
        <div className="flex-1 flex items-center justify-between gap-[3px] min-w-0">
          {Array.from({ length: BAR_COUNT }).map((_, idx) => (
            <span
              key={idx}
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              style={{ transform: 'scaleY(0.1)' }}
              className="flex-1 h-7 rounded-full bg-gradient-to-t from-[#6D28D9] via-[#8B5CF6] to-[#EC4899] dark:from-[#8B5CF6] dark:via-[#A78BFA] dark:to-[#F472B6] origin-center will-change-transform"
            />
          ))}
        </div>
        <span className="text-[11px] font-mono font-medium text-[#645E78] dark:text-[#9E97B5] tabular-nums shrink-0">
          {formatElapsed(elapsedMs)}
        </span>
      </div>

      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.9 }}
        transition={VESPER_BOUNCE_SPRING}
        onClick={handleStopAndTranscribe}
        aria-label="Stop and convert voice to text"
        title="Done — convert speech to text"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl ios-plum-button text-white shadow-[0_6px_18px_rgba(109,40,217,0.28)] shrink-0"
      >
        <Check className="w-5 h-5" aria-hidden="true" />
      </motion.button>
    </motion.div>
  );
}
