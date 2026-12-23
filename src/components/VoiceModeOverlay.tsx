import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X, Volume2, VolumeX } from 'lucide-react';
import { LiquidSphere } from './LiquidSphere';
import type { SphereState, PlatformSettings } from '../types';

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceModeOverlayProps {
  open: boolean;
  onClose: () => void;
  settings: PlatformSettings;
  onSendVoicePrompt: (prompt: string) => Promise<string | null>;
}

export function VoiceModeOverlay({
  open,
  onClose,
  settings,
  onSendVoicePrompt,
}: VoiceModeOverlayProps) {
  const [phase, setPhase] = useState<SphereState>('listening');
  const [muted, setMuted] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const stopAudioMeter = () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setAudioLevel(0);
  };

  const stopRecognition = () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const speakResponse = (text: string) => {
    if (!autoSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (openRef.current && !muted) {
        startListening();
      }
      return;
    }
    stopSpeech();
    const cleaned = text.replace(/[#*_`>~[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = 'pt-BR';
    utter.rate = 1.02;
    utter.onstart = () => setPhase('speaking');
    utter.onend = () => {
      if (openRef.current && !muted) {
        startListening();
      } else {
        setPhase('idle');
      }
    };
    utter.onerror = () => {
      if (openRef.current && !muted) startListening();
      else setPhase('idle');
    };
    window.speechSynthesis.speak(utter);
  };

  const startAudioMeter = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!openRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        if (!openRef.current) return;
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length / 255;
        setAudioLevel(Math.min(1, avg * 2.1));
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      // mic meter optional
    }
  };

  const startListening = () => {
    setErrorMsg(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setPhase('idle');
      setErrorMsg(
        'Seu navegador não oferece reconhecimento de voz nativo. Use Chrome ou Edge para conversar por voz.'
      );
      return;
    }

    stopRecognition();
    const rec = new SR();
    rec.lang = 'pt-BR';
    rec.continuous = false;
    rec.interimResults = true;
    let finalPhrase = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalPhrase += `${res[0].transcript} `;
        } else {
          interim += res[0].transcript;
        }
      }
      setTranscript((finalPhrase + interim).trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setErrorMsg('Permissão de microfone negada no navegador.');
        setPhase('idle');
      } else if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setErrorMsg('Não foi possível captar áudio. Tente novamente.');
        setPhase('idle');
      }
    };

    rec.onend = async () => {
      const spoken = finalPhrase.trim();
      if (!openRef.current || muted) return;
      if (spoken.length > 0) {
        setPhase('thinking');
        setReplyText('');
        const answer = await onSendVoicePrompt(spoken);
        if (!openRef.current) return;
        if (answer) {
          setReplyText(answer);
          setTranscript('');
          speakResponse(answer);
        } else {
          setPhase('idle');
        }
      } else if (openRef.current && !muted) {
        setPhase('idle');
      }
    };

    recRef.current = rec;
    setPhase('listening');
    try {
      rec.start();
    } catch {
      setPhase('idle');
    }
  };

  useEffect(() => {
    if (open) {
      setMuted(false);
      setTranscript('');
      setReplyText('');
      setErrorMsg(null);
      void startAudioMeter();
      startListening();
    } else {
      stopRecognition();
      stopAudioMeter();
      stopSpeech();
    }
    return () => {
      stopRecognition();
      stopAudioMeter();
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const accent = settings.theme.primaryColor || '#10b981';
  const statusLabel =
    phase === 'listening'
      ? 'Ouvindo...'
      : phase === 'thinking'
      ? 'Pensando...'
      : phase === 'speaking'
      ? 'Respondendo...'
      : muted
      ? 'Microfone pausado'
      : 'Toque no microfone para falar';

  const bars = [0.4, 0.7, 1, 0.85, 0.55, 0.95, 0.65, 0.45, 0.8, 0.5, 0.9, 0.4];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 sm:p-10"
      style={{ backgroundColor: '#020403' }}
      role="dialog"
      aria-modal="true"
      aria-label="Modo de voz"
    >
      {/* Top header */}
      <div className="w-full max-w-2xl flex items-center justify-between">
        <span className="font-display text-sm font-medium tracking-wide text-[#e2e8f0]">
          {settings.aiName || 'PEAR AI'}
        </span>
        <button
          type="button"
          onClick={() => setAutoSpeak((v) => !v)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300/12 text-xs text-[#cbd5e1] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
        >
          {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          <span>{autoSpeak ? 'Leitura ativa' : 'Leitura silenciada'}</span>
        </button>
      </div>

      {/* Center Sphere + State */}
      <div className="flex flex-col items-center justify-center flex-1 w-full max-w-xl text-center">
        <div className="relative flex items-center justify-center mb-8">
          <div
            className={`absolute w-[310px] h-[310px] sm:w-[370px] sm:h-[370px] rounded-full border pointer-events-none ${
              settings.theme.animationsEnabled && phase !== 'idle' ? 'pear-ripple-ring' : ''
            }`}
            style={{
              borderColor: `${accent}35`,
              boxShadow: `0 0 80px -20px ${accent}55`,
            }}
          />
          <LiquidSphere
            size={280}
            state={phase}
            primaryColor={accent}
            sphereStyle={settings.theme.sphereStyle}
            scale={settings.theme.sphereScale}
            animationSpeed={settings.theme.animationSpeed}
            animationsEnabled={settings.theme.animationsEnabled}
            audioLevel={audioLevel}
          />
        </div>

        <h2
          className="font-display text-3xl sm:text-4xl font-medium tracking-tight mb-3"
          style={{ color: phase === 'listening' ? accent : '#f4f7f6' }}
        >
          {statusLabel}
        </h2>

        <p className="text-sm text-[#98a8a2] max-w-md min-h-[44px] leading-relaxed">
          {errorMsg
            ? errorMsg
            : transcript
            ? transcript
            : replyText
            ? replyText.slice(0, 220) + (replyText.length > 220 ? '...' : '')
            : settings.welcomeTitle || 'Como posso ajudar você hoje?'}
        </p>
      </div>

      {/* Bottom Dock matching reference aesthetic */}
      <div className="flex items-center gap-6">
        <button
          type="button"
          onClick={() => {
            const nextMuted = !muted;
            setMuted(nextMuted);
            if (nextMuted) {
              stopRecognition();
              stopSpeech();
              setPhase('idle');
            } else {
              startListening();
            }
          }}
          aria-label={muted ? 'Ativar microfone' : 'Silenciar microfone'}
          className="w-14 h-14 rounded-full border border-slate-300/15 bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-center text-[#cbd5e1] transition-colors cursor-pointer"
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {/* Central waveform pill button */}
        <button
          type="button"
          onClick={() => {
            stopSpeech();
            if (phase === 'listening') {
              stopRecognition();
            } else {
              setMuted(false);
              startListening();
            }
          }}
          aria-label="Alternar escuta"
          className="h-14 px-7 rounded-full flex items-center justify-center gap-1.5 border transition-all cursor-pointer"
          style={{
            backgroundColor: `${accent}18`,
            borderColor: `${accent}66`,
            boxShadow: `0 0 28px -8px ${accent}88`,
          }}
        >
          {bars.map((b, i) => {
            const h =
              phase === 'listening'
                ? Math.max(8, Math.round(b * (16 + audioLevel * 22)))
                : phase === 'speaking' || phase === 'thinking'
                ? Math.max(8, Math.round(b * 26))
                : 8;
            return (
              <span
                key={i}
                className="w-[3px] rounded-full transition-all duration-150"
                style={{
                  height: `${h}px`,
                  backgroundColor: accent,
                  animation:
                    settings.theme.animationsEnabled &&
                    (phase === 'speaking' || phase === 'thinking')
                      ? `pear-bar-wave ${0.7 + (i % 4) * 0.14}s ease-in-out infinite`
                      : undefined,
                }}
              />
            );
          })}
        </button>

        <button
          type="button"
          onClick={() => {
            stopRecognition();
            stopAudioMeter();
            stopSpeech();
            onClose();
          }}
          aria-label="Encerrar modo de voz"
          className="w-14 h-14 rounded-full border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 flex items-center justify-center text-red-300 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
