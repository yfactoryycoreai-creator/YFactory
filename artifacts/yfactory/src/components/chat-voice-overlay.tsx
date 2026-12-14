import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AudioLines, Mic, Square, Volume2, VolumeX, X } from 'lucide-react';
import {
  isVoiceInputSupported,
  resolveSpeechLocale,
  startVoiceRecognition,
} from '@/lib/chatAttachments';
import {
  findPreferredSpeechVoice,
  isSpeechSynthesisSupported,
} from '@/lib/appPreferences';

type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

type Props = {
  open: boolean;
  locale: string;
  modelName: string | null;
  hasModel: boolean;
  onClose: () => void;
  onStopGeneration: () => void;
  onSendVoicePrompt: (transcript: string) => Promise<string | null>;
};

export default function ChatVoiceOverlay({
  open,
  locale,
  modelName,
  hasModel,
  onClose,
  onStopGeneration,
  onSendVoicePrompt,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const stopRecognitionRef = useRef<(() => void) | null>(null);
  const openRef = useRef(open);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [errorText, setErrorText] = useState('');

  const lower = (locale || 'en').toLowerCase();
  const isAr = lower.startsWith('ar');
  const isFr = lower.startsWith('fr');
  const tr = useCallback(
    (ar: string, fr: string, en: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr],
  );

  const speechInputSupported = isVoiceInputSupported();
  const speechOutputSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const stopAllAudio = useCallback(() => {
    stopRecognitionRef.current?.();
    stopRecognitionRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const beginListening = useCallback(() => {
    if (!openRef.current || !speechInputSupported || !hasModel) return;
    stopAllAudio();
    setErrorText('');
    setTranscript('');
    setPhase('listening');

    let latestFinal = '';
    const stopFn = startVoiceRecognition({
      lang: locale,
      onTranscript: (spoken, isFinal) => {
        setTranscript(spoken);
        if (isFinal) {
          latestFinal = spoken.trim();
        }
      },
      onError: (code) => {
        stopRecognitionRef.current = null;
        if (code === 'no-speech' || code === 'aborted') {
          if (openRef.current && !busyRef.current) setPhase('idle');
          return;
        }
        setPhase('error');
        setErrorText(
          tr(
            'تعذّر التقاط الصوت. تحقق من إذن الميكروفون ثم حاول مجدداً.',
            'Impossible de capter votre voix. Vérifiez les permissions du micro.',
            'Could not capture speech. Check microphone permissions and try again.',
          ),
        );
      },
      onEnd: () => {
        stopRecognitionRef.current = null;
        const promptText = latestFinal.trim();
        if (!openRef.current) return;
        if (!promptText) {
          if (!busyRef.current) setPhase('idle');
          return;
        }
        busyRef.current = true;
        setPhase('thinking');
        void (async () => {
          try {
            const reply = await onSendVoicePrompt(promptText);
            if (!openRef.current) return;
            if (!reply || !reply.trim()) {
              setPhase('idle');
              return;
            }
            const cleanReply = reply.trim();
            setLastReply(cleanReply);

            if (mutedRef.current || !speechOutputSupported) {
              setPhase('idle');
              return;
            }

            setPhase('speaking');
            const synth = window.speechSynthesis;
            synth.cancel();
            const utt = new SpeechSynthesisUtterance(cleanReply);
            const detected = resolveSpeechLocale(locale, cleanReply);
            const preferred = findPreferredSpeechVoice(detected);
            if (preferred) {
              utt.voice = preferred;
              utt.lang = preferred.lang || detected;
            } else {
              utt.lang = detected;
            }
            utt.onend = () => {
              if (!openRef.current) return;
              setPhase('idle');
            };
            utt.onerror = () => {
              if (!openRef.current) return;
              setPhase('idle');
            };
            synth.speak(utt);
          } catch {
            if (!openRef.current) return;
            setPhase('error');
            setErrorText(
              tr(
                'تعذّر الحصول على رد من النموذج حالياً.',
                'Impossible de recevoir une réponse du modèle.',
                'Could not get a reply from the active model.',
              ),
            );
          } finally {
            busyRef.current = false;
          }
        })();
      },
    });

    if (!stopFn) {
      setPhase('error');
      setErrorText(
        tr(
          'المحادثة الصوتية غير مدعومة في هذا المتصفح.',
          'La conversation vocale n’est pas prise en charge dans ce navigateur.',
          'Voice conversation is not supported in this browser.',
        ),
      );
      return;
    }
    stopRecognitionRef.current = stopFn;
  }, [
    hasModel,
    locale,
    onSendVoicePrompt,
    speechInputSupported,
    speechOutputSupported,
    stopAllAudio,
    tr,
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setErrorText('');
      setTranscript('');
      setLastReply('');
      setPhase('idle');
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // ignore
        }
      }
      if (speechInputSupported && hasModel) {
        const timer = window.setTimeout(() => {
          beginListening();
        }, 120);
        return () => window.clearTimeout(timer);
      }
      return undefined;
    } else {
      stopAllAudio();
      if (dialog.open) dialog.close();
      return undefined;
    }
  }, [open, speechInputSupported, hasModel, beginListening, stopAllAudio]);

  useEffect(() => {
    return () => {
      stopAllAudio();
    };
  }, [stopAllAudio]);

  const handleClose = () => {
    stopAllAudio();
    if (phase === 'thinking') {
      onStopGeneration();
    }
    onClose();
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        if (phase === 'speaking') setPhase('idle');
      }
      return next;
    });
  };

  const handlePrimaryAction = () => {
    if (phase === 'listening') {
      stopRecognitionRef.current?.();
      stopRecognitionRef.current = null;
      return;
    }
    if (phase === 'thinking') {
      onStopGeneration();
      setPhase('idle');
      return;
    }
    if (phase === 'speaking') {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setPhase('idle');
      return;
    }
    beginListening();
  };

  const statusLabel =
    !speechInputSupported
      ? tr(
          'المتصفح لا يدعم Web Speech API',
          'Web Speech API non pris en charge',
          'Browser does not support Web Speech API',
        )
      : !hasModel
        ? tr(
            'أضف مفتاح مزوّد ونموذجاً أولاً لبدء المحادثة الصوتية',
            'Ajoutez une clé API et un modèle pour utiliser le mode vocal',
            'Configure an API key and model first to start Voice Conversation',
          )
        : phase === 'listening'
          ? tr('جارٍ الاستماع... تكلّم الآن', 'Écoute en cours… parlez maintenant', 'Listening… speak now')
          : phase === 'thinking'
            ? tr('جارٍ التفكير وتوليد الرد...', 'Réflexion et génération…', 'Thinking & generating reply…')
            : phase === 'speaking'
              ? tr('جارٍ التحدث بالرد...', 'Lecture de la réponse…', 'Speaking reply…')
              : phase === 'error'
                ? errorText
                : tr('اضغط للتحدث', 'Appuyez pour parler', 'Tap to speak');

  return (
    <dialog
      ref={dialogRef}
      className="yf-voice-modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClose={() => {
        if (open) handleClose();
      }}
      data-testid="modal-voice-conversation"
    >
      {open && (
        <div className="yf-voice-shell" dir={isAr ? 'rtl' : 'ltr'}>
          <header className="yf-voice-head">
            <div className="yf-voice-title-block">
              <h1 id={titleId} className="yf-voice-title">
                {tr('المحادثة الصوتية', 'Conversation vocale', 'Voice Conversation')}
              </h1>
              {modelName && (
                <span className="yf-voice-model" dir="ltr">
                  {modelName}
                </span>
              )}
            </div>
            <button
              type="button"
              className="yf-voice-close-btn"
              onClick={handleClose}
              aria-label={tr('إغلاق', 'Fermer', 'Close')}
              data-testid="button-voice-close"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div className="yf-voice-stage">
            <div
              className={`yf-voice-orb is-${phase}`}
              aria-hidden="true"
            >
              <AudioLines size={36} />
            </div>

            <p className="yf-voice-status" role="status">
              {statusLabel}
            </p>

            {!speechInputSupported && (
              <p className="yf-voice-fallback-note">
                {tr(
                  'تعتمد المحادثة الصوتية المحلية على Web Speech API داخل المتصفح دون خوادم وسيطة. جرّب Chrome أو Edge أو Safari الحديث، أو استخدم الإدخال النصي.',
                  'Le mode vocal local utilise l’API Web Speech directement dans le navigateur sans serveur. Essayez Chrome, Edge ou Safari récent, ou utilisez la saisie texte.',
                  'Zero-server Voice Conversation uses the browser Web Speech API directly. Try Chrome, Edge, or a recent Safari version, or continue with text input.',
                )}
              </p>
            )}

            {transcript && (
              <div className="yf-voice-transcript" dir="auto">
                <small>{tr('أنت', 'Vous', 'You')}</small>
                <p>{transcript}</p>
              </div>
            )}

            {lastReply && (
              <div className="yf-voice-reply" dir="auto">
                <small>YFactory</small>
                <p>{lastReply}</p>
              </div>
            )}
          </div>

          <footer className="yf-voice-controls">
            <button
              type="button"
              className={`yf-voice-ctrl-btn ${muted ? 'is-muted' : ''}`}
              onClick={handleToggleMute}
              disabled={!speechOutputSupported}
              aria-label={
                muted
                  ? tr('إلغاء الكتم', 'Réactiver le son', 'Unmute')
                  : tr('كتم الصوت', 'Couper le son', 'Mute')
              }
              title={
                muted
                  ? tr('إلغاء الكتم', 'Réactiver le son', 'Unmute')
                  : tr('كتم الصوت', 'Couper le son', 'Mute')
              }
              data-testid="button-voice-mute"
            >
              {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
              <span>
                {muted
                  ? tr('مكتوم', 'Muet', 'Muted')
                  : tr('الصوت', 'Son', 'Sound')}
              </span>
            </button>

            <button
              type="button"
              className={`yf-voice-primary-btn is-${phase}`}
              onClick={handlePrimaryAction}
              disabled={!speechInputSupported || !hasModel}
              autoFocus
              aria-label={
                phase === 'listening' || phase === 'thinking' || phase === 'speaking'
                  ? tr('إيقاف', 'Arrêter', 'Stop')
                  : tr('تحدث', 'Parler', 'Speak')
              }
              data-testid="button-voice-primary"
            >
              {phase === 'listening' || phase === 'thinking' || phase === 'speaking' ? (
                <Square size={20} aria-hidden="true" />
              ) : (
                <Mic size={22} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="yf-voice-ctrl-btn"
              onClick={handleClose}
              aria-label={tr('إنهاء', 'Terminer', 'Close')}
              data-testid="button-voice-end"
            >
              <X size={20} aria-hidden="true" />
              <span>{tr('إنهاء', 'Quitter', 'End')}</span>
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
