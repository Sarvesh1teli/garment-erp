import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Mic, Square, X } from 'lucide-react';
import { getStoredGeminiApiKey, setStoredGeminiApiKey } from './voiceWorkEntry';
import {
  parseStaffTranscriptLocally,
  parseVoiceStaffWithGemini,
  type VoiceStaffParseResult,
} from './voiceStaffEntry';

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

export function VoiceStaffEntryButton({
  units,
  onApply,
}: {
  units?: string[];
  onApply: (result: VoiceStaffParseResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState(() => getStoredGeminiApiKey());
  const [mode, setMode] = useState<'fast' | 'ai'>(() => (getStoredGeminiApiKey() ? 'ai' : 'fast'));
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN' | 'kn-IN'>('en-IN');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [manualText, setManualText] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<VoiceStaffParseResult | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechRef = useRef<SpeechRecLike | null>(null);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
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
      setError('Add a Gemini API key to use AI Audio mode, or switch to Fast (Browser Speech).');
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
          const parsed = await parseVoiceStaffWithGemini({
            audioBlob: blob,
            mimeType: recorder.mimeType || 'audio/webm',
            apiKey: activeKey,
            langHint: lang,
            units,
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

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Browser Speech Recognition is not supported here. Add a Gemini API Key or type below.');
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
        setResult(parseStaffTranscriptLocally(transcript));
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
        title="Speak one or multiple staff members in Hindi, Hinglish, Kannada, Kanglish or English"
      >
        <Mic size={15} /> Voice Entry
      </button>

      {open &&
        createPortal(
          <div className="stock-modal-overlay bom-modal-overlay" onClick={close}>
            <section
              className="card measurement-form bom-template-modal"
              style={{ maxWidth: 660, width: '95vw', padding: 0, overflow: 'hidden' }}
              role="dialog"
              aria-modal="true"
              aria-label="Voice Staff Entry"
              onClick={e => e.stopPropagation()}
            >
              <div className="form-title" style={{ margin: 0, padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
                <div>
                  <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Mic size={18} /> Voice Staff Entry (Single or Multiple)
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
                    Speak one or multiple staff (e.g. &ldquo;Ramesh Tailor 9876543210 fixed monthly 15000, Suresh Helper daily 600&rdquo;).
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
                      {apiKey.trim() ? 'Gemini Key ✓' : 'Add Gemini Key'}
                    </button>
                  </div>
                </div>

                {showKeyInput && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8 }}>
                    <input
                      type="password"
                      placeholder="Paste Gemini API key (saved locally in this browser)"
                      value={apiKey}
                      onChange={e => setApiKey(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="primary mini-action"
                      onClick={() => {
                        setStoredGeminiApiKey(apiKey);
                        if (apiKey.trim()) setMode('ai');
                        setShowKeyInput(false);
                        setError('');
                      }}
                    >
                      Save Key
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0' }}>
                  {!recording ? (
                    <button type="button" className="primary" disabled={processing} onClick={startVoice} style={{ padding: '12px 24px', fontSize: 15 }}>
                      <Mic size={18} /> {processing ? 'Understanding voice...' : 'Start Speaking'}
                    </button>
                  ) : (
                    <button type="button" className="danger-btn" onClick={stopVoice} style={{ padding: '12px 24px', fontSize: 15 }}>
                      <Square size={16} /> Stop &amp; Fill Staff
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Recognized / Test Text (separate multiple staff with comma or &ldquo;and&rdquo;)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={manualText}
                      onChange={e => setManualText(e.target.value)}
                      placeholder="e.g. Ramesh Tailor 9876543210 fixed 15000, Suresh Helper daily 600"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="outline"
                      disabled={!manualText.trim()}
                      onClick={() => setResult(parseStaffTranscriptLocally(manualText))}
                    >
                      Parse Text
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="stock-form-error" role="alert" style={{ margin: 0 }}>
                    {error}
                  </div>
                )}

                {result && (
                  <div style={{ padding: '12px 14px', background: result.items.length ? '#f0fdf4' : '#fef2f2', border: `1px solid ${result.items.length ? '#bbf7d0' : '#fecaca'}`, borderRadius: 8, display: 'grid', gap: 6, fontSize: 13 }}>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>
                      Matched {result.items.length} Staff {result.items.length === 1 ? 'Member' : 'Members'}
                    </div>
                    {result.items.map((item, idx) => (
                      <div key={idx}>
                        <strong>#{idx + 1}: {item.name}</strong> · {item.type} · {item.salaryType}
                        {item.salaryType === 'Fixed Monthly' && item.monthlySalary > 0 ? ` (Rs. ${item.monthlySalary})` : ''}
                        {item.salaryType === 'Daily Wage' && item.dailyRate > 0 ? ` (Rs. ${item.dailyRate})` : ''}
                        {item.mobile ? ` · ${item.mobile}` : ''}
                        {item.joiningDate ? ` · Joined: ${item.joiningDate}` : ''}
                      </div>
                    ))}
                    {!result.items.length && <div style={{ color: '#b91c1c' }}>No staff names recognized. Try speaking or typing clearly.</div>}
                  </div>
                )}

                <div className="form-actions" style={{ margin: 0 }}>
                  <button type="button" className="outline" onClick={close}>Cancel</button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!result || result.items.length === 0}
                    onClick={() => {
                      if (result && result.items.length > 0) {
                        onApply(result);
                        close();
                      }
                    }}
                  >
                    <Check size={15} /> Apply to Form
                  </button>
                </div>
              </div>
            </section>
          </div>,
          document.body
        )}
    </>
  );
}
