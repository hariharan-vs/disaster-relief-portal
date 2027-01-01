import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, AlertCircle } from 'lucide-react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechConstructor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface VoiceInputProps {
  onTranscript: (text: string, lang: 'en-IN' | 'ta-IN') => void;
}

export function VoiceInput({ onTranscript }: VoiceInputProps) {
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'ta-IN'>('en-IN');
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const supported = getSpeechConstructor() !== null;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleListening = () => {
    setMessage(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      setInterimText('');
      return;
    }

    if (!navigator.onLine) {
      setMessage('Voice dictation requires an internet connection. Please type your report below.');
      return;
    }

    const Ctor = getSpeechConstructor();
    if (!Ctor) {
      setMessage('Voice input is not supported in this browser. Use Chrome/Edge or type directly.');
      return;
    }

    const rec = new Ctor();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interimChunk += transcript;
        }
      }
      if (finalChunk.trim()) {
        onTranscript(finalChunk.trim(), speechLang);
      }
      setInterimText(interimChunk);
    };

    rec.onerror = (event) => {
      setListening(false);
      setInterimText('');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMessage('Microphone permission denied. Allow mic access or type your report.');
      } else if (event.error === 'network') {
        setMessage('Speech service unreachable right now. Please type your report instead.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setMessage(`Voice input stopped (${event.error}). You can continue typing.`);
      }
    };

    rec.onend = () => {
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setMessage('Could not start microphone. Please type your report.');
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <fieldset className="flex items-center gap-2 border-0 p-0 m-0">
          <legend className="visually-hidden">Voice input language</legend>
          <span className="text-xs font-semibold text-slate-700">Voice language:</span>
          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-900">
            <input
              type="radio"
              name="voice-lang"
              value="en-IN"
              checked={speechLang === 'en-IN'}
              onChange={() => setSpeechLang('en-IN')}
              disabled={listening}
              className="accent-blue-700"
            />
            <span>English</span>
          </label>
          <label
            lang="ta"
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:checked]:text-blue-900"
          >
            <input
              type="radio"
              name="voice-lang"
              value="ta-IN"
              checked={speechLang === 'ta-IN'}
              onChange={() => setSpeechLang('ta-IN')}
              disabled={listening}
              className="accent-blue-700"
            />
            <span>தமிழ் (Tamil)</span>
          </label>
        </fieldset>

        <button
          type="button"
          onClick={toggleListening}
          aria-pressed={listening}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            listening
              ? 'bg-red-600 text-white hover:bg-red-700'
              : supported
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'border border-slate-300 bg-slate-200 text-slate-600'
          }`}
        >
          {listening ? (
            <>
              <MicOff className="h-4 w-4" aria-hidden="true" />
              <span>Stop Dictation</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>{supported ? 'Speak Report' : 'Voice Unavailable'}</span>
            </>
          )}
        </button>
      </div>

      {listening && (
        <p role="status" aria-live="polite" className="mt-2 text-xs font-medium text-red-700">
          Listening ({speechLang === 'ta-IN' ? 'Tamil' : 'English'})…{' '}
          {interimText ? <span className="text-slate-700 italic">“{interimText}”</span> : 'Speak clearly now.'}
        </p>
      )}
      {!supported && !message && (
        <p className="mt-2 text-xs text-slate-600">
          Web Speech API is not available in this browser (works best in Chrome/Edge while online). Type your report in English, Tamil, or Tanglish below.
        </p>
      )}
      {message && (
        <p role="status" aria-live="polite" className="mt-2 flex items-start gap-1.5 text-xs font-medium text-amber-900">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{message}</span>
        </p>
      )}
    </div>
  );
}
