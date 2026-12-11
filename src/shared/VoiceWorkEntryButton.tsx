import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Mic, Square, X } from 'lucide-react';
import {
  getStoredGeminiApiKey,
  parseTranscriptLocally,
  parseVoiceWorkWithGemini,
  setStoredGeminiApiKey,
  type VoiceEmployeeOption,
  type VoiceParseResult,
  type VoiceWorkTypeOption,
} from './voiceWorkEntry';

type SpeechRecLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function VoiceWorkEntryButton({
  employees,
  workTypes,
  onApply,
}: {
  employees: VoiceEmployeeOption[];
  workTypes: VoiceWorkTypeOption[];
  onApply: (result: VoiceParseResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState(() => getStoredGeminiApiKey());
  const [mode, setMode] = useState<'fast' | 'ai'>(() => (getStoredGeminiApiKey() ? 'ai' : 'fast'));
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN' | 'kn-IN'>('en-IN');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [manualText, setManualText] = useState('');
  const [result, setResult] = useState<VoiceParseResult | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const speechRef = useRef<SpeechRecLike | null>(null);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  const close = () => {
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
    try {
      speechRef.current?.stop();
    } catch {
      // ignore
    }
    stopStream();
    setRecording(false);
    setProcessing(false);
    setOpen(false);
  };

  const startAiRecording = async (activeKey: string) => {
    if (!activeKey) {
      setShowKeyInput(true);
      setError('Add a Gemini API key to use AI Audio mode, or switch to Fast (Instant).');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 16000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 16000 });
      chunksRef.current = [];
      recorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stopStream();
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 100) {
          setError('No audio captured. Please try speaking again.');
          return;
        }
        setProcessing(true);
        try {
          const parsed = await parseVoiceWorkWithGemini({
            audioBlob: blob,
            mimeType: recorder.mimeType || 'audio/webm',
            employees,
            workTypes,
            apiKey: activeKey,
            langHint: lang,
          });
          setResult(parsed);
          setManualText(parsed.transcript);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to parse voice audio.');
        } finally {
          setProcessing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (err) {
      stopStream();
      setError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  };

  const startVoice = async () => {
    setError('');
    setResult(null);
    const activeKey = apiKey.trim();

    if (mode === 'ai') {
      await startAiRecording(activeKey);
      return;
    }

    // Fallback: Browser Web Speech API
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Browser Speech Recognition is not supported here. Add a Gemini API Key or type a sentence below.');
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = event => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const text = event.results[i]?.[0]?.transcript?.trim();
          if (text) parts.push(text);
        }
        const transcript = parts.join(' ').trim();
        if (!transcript) return;
        setManualText(transcript);
        setResult(parseTranscriptLocally({ transcript, employees, workTypes }));
      };
      rec.onerror = event => {
        setRecording(false);
        if (event.error === 'network') {
          if (activeKey) {
            setMode('ai');
            setError('');
            void startAiRecording(activeKey);
          } else {
            setError('Browser Speech is blocked in this Chromium/Electron environment (network error). Use AI Audio (Gemini) or type below.');
          }
        } else {
          setError(`Speech error: ${event.error || 'unknown'}. You can also type below or use AI Audio (Gemini).`);
        }
      };
      rec.onend = () => setRecording(false);
      speechRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (err) {
      setRecording(false);
      setError(err instanceof Error ? err.message : 'Unable to start speech recognition.');
    }
  };

  const stopVoice = () => {
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
    try {
      speechRef.current?.stop();
    } catch {
      // ignore
    }
    setRecording(false);
  };

  return (
    <>
      <button
        type="button"
        className="outline"
        onClick={() => {
          const stored = getStoredGeminiApiKey();
          setApiKey(stored);
          if (stored) setMode('ai');
          setError('');
          setResult(null);
          setManualText('');
          setOpen(true);
        }}
        title="Speak production entry in Hindi, Hinglish, Kannada, Kanglish or English"
      >
        <Mic size={15} /> Voice Entry
      </button>

      {open &&
        createPortal(
          <div className="stock-modal-overlay bom-modal-overlay" onClick={close}>
            <section
              className="card measurement-form bom-template-modal"
              style={{ maxWidth: 640, width: '95vw', padding: 0, overflow: 'hidden' }}
              role="dialog"
              aria-modal="true"
              aria-label="Voice Work Entry"
              onClick={e => e.stopPropagation()}
            >
              <div className="form-title" style={{ margin: 0, padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
                <div>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Mic size={18} /> Voice Work Entry
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
                    Speak in Hindi, Hinglish, Kannada, Kanglish, or English (e.g. &ldquo;Tailor-1 50 shirt stitching&rdquo;). Review before saving.
                  </p>
                </div>
                <button type="button" className="outline" onClick={close}>
                  <X size={15} /> Close
                </button>
              </div>

              <div style={{ padding: '16px 20px', display: 'grid', gap: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button type="button" className={mode === 'fast' ? 'primary mini-action' : 'outline mini-action'} onClick={() => { setMode('fast'); setError(''); }}>
                      Fast (Browser Speech)
                    </button>
                    <button type="button" className={mode === 'ai' ? 'primary mini-action' : 'outline mini-action'} onClick={() => { setMode('ai'); setError(''); if (!apiKey.trim()) setShowKeyInput(true); }}>
                      AI Audio (Gemini)
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {mode === 'fast' && (
                      <select value={lang} onChange={e => setLang(e.target.value as 'en-IN' | 'hi-IN' | 'kn-IN')} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 12 }}>
                        <option value="en-IN">English / Hinglish (en-IN)</option>
                        <option value="hi-IN">Hindi (hi-IN)</option>
                        <option value="kn-IN">Kannada (kn-IN)</option>
                      </select>
                    )}
                    <button type="button" className="outline mini-action" onClick={() => setShowKeyInput(v => !v)}>
                      {showKeyInput ? 'Hide API Key' : apiKey.trim() ? 'Gemini Key ✓' : 'Add Gemini Key'}
                    </button>
                  </div>
                </div>

                {showKeyInput && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={e => {
                        setApiKey(e.target.value);
                        setStoredGeminiApiKey(e.target.value);
                      }}
                      placeholder="Paste Gemini API key (saved locally)"
                      style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                    {apiKey && (
                      <button
                        type="button"
                        className="outline mini-action"
                        onClick={() => {
                          setApiKey('');
                          setStoredGeminiApiKey('');
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                  {!recording ? (
                    <button type="button" className="primary" disabled={processing} onClick={startVoice} style={{ padding: '10px 20px' }}>
                      <Mic size={16} /> {processing ? 'Understanding voice...' : 'Start Speaking'}
                    </button>
                  ) : (
                    <button type="button" className="danger-btn" onClick={stopVoice} style={{ padding: '10px 20px' }}>
                      <Square size={15} /> Stop &amp; Fill Entry
                    </button>
                  )}
                </div>

                <label style={{ fontSize: 12, fontWeight: 600, color: '#334155', display: 'grid', gap: 6 }}>
                  Recognized / Test Text
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={manualText}
                      onChange={e => setManualText(e.target.value)}
                      placeholder="Spoken text appears here (or type e.g. 'Tailor-1 50 Stitching')"
                      style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                    <button
                      type="button"
                      className="outline"
                      disabled={!manualText.trim()}
                      onClick={() => setResult(parseTranscriptLocally({ transcript: manualText, employees, workTypes }))}
                    >
                      Parse Text
                    </button>
                  </div>
                </label>

                {error && (
                  <p role="alert" className="stock-form-error" style={{ margin: 0 }}>
                    {error}
                  </p>
                )}

                {result && (
                  <div style={{ padding: '12px 14px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, fontSize: 13, display: 'grid', gap: 6 }}>
                    <div>
                      <strong>Matched Staff:</strong> {result.employeeName || <span style={{ color: '#b45309' }}>Not matched (select manually)</span>}
                    </div>
                    {result.rows.map((r, i) => (
                      <div key={i}>
                        <strong>Row {i + 1}:</strong> {r.workTypeName || <span style={{ color: '#b45309' }}>Work type not matched</span>} · Qty: <strong>{r.quantity || 0}</strong>
                        {r.remarks ? ` · Remarks: ${r.remarks}` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="form-actions" style={{ padding: '12px 20px', borderTop: '1px solid #e2e8f0', margin: 0 }}>
                <button type="button" className="outline" onClick={close}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={!result}
                  onClick={() => {
                    if (!result) return;
                    onApply(result);
                    close();
                  }}
                >
                  <Check size={15} /> Apply to Form
                </button>
              </div>
            </section>
          </div>,
          document.body
        )}
    </>
  );
}
