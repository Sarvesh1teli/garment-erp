export type VoiceEmployeeOption = {
  id: string;
  name: string;
  type?: string;
};

export type VoiceWorkTypeOption = {
  id: string;
  code?: string;
  name: string;
  unit?: string;
  rate: number;
};

export type VoiceParsedRow = {
  workTypeId: string;
  workTypeName?: string;
  quantity: number;
  remarks: string;
};

export type VoiceParseResult = {
  transcript: string;
  employeeId?: string;
  employeeName?: string;
  date?: string;
  rows: VoiceParsedRow[];
  engine: 'gemini' | 'browser';
};

export const GEMINI_KEY_STORAGE = 'garment_gemini_api_key';

export function getStoredGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export async function parseVoiceWorkWithGemini({
  audioBlob,
  mimeType,
  employees,
  workTypes,
  apiKey,
  langHint,
}: {
  audioBlob: Blob;
  mimeType: string;
  employees: VoiceEmployeeOption[];
  workTypes: VoiceWorkTypeOption[];
  apiKey: string;
  langHint?: string;
}): Promise<VoiceParseResult> {
  const base64Audio = await blobToBase64(audioBlob);
  const empList = employees.map(e => `- id: "${e.id}", name: "${e.name}", role: "${e.type || 'Staff'}"`).join('\n');
  const wtList = workTypes.map(w => `- id: "${w.id}", code: "${w.code || ''}", name: "${w.name}", unit: "${w.unit || 'pcs'}"`).join('\n');
  const today = new Date().toISOString().slice(0, 10);
  const langNote = langHint === 'kn-IN' ? ' (likely Kannada / Kanglish)' : langHint === 'hi-IN' ? ' (likely Hindi / Hinglish)' : langHint === 'en-IN' ? ' (likely Indian English)' : '';

  const prompt = `You are an assistant for a garment factory ERP in India.
The worker or supervisor is speaking a daily production work entry in Hindi, Hinglish, Kannada, Kanglish, or English${langNote}.
Listen to the audio and extract:
1. "transcript": exact words/meaning spoken.
2. "employeeId": best matching employee id from the list below (or "" if unclear).
3. "date": YYYY-MM-DD if a date is mentioned (today is ${today}), otherwise "".
4. "rows": array of work entries mentioned, each with:
   - "workTypeId": best matching work type id from the list below (or "" if unclear)
   - "quantity": positive number of pieces/units
   - "remarks": any extra note (garment color, batch, order, etc., or "")

Active Staff:
${empList || '(none)'}

Active Work Types:
${wtList || '(none)'}

Return ONLY valid JSON matching:
{"transcript":"...","employeeId":"...","date":"...","rows":[{"workTypeId":"...","quantity":0,"remarks":"..."}]}`;

  const cleanMime = (mimeType || 'audio/webm').split(';')[0];
  const models = ['gemini-3.8-flash', 'gemini-2.5-flash'];
  const payload = JSON.stringify({
    contents: [
      {
        parts: [
          { text: prompt },
          { inline_data: { mime_type: cleanMime, data: base64Audio } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1,
    },
  });

  let response: Response | null = null;
  for (let i = 0; i < models.length; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${models[i]}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          signal: controller.signal,
        }
      );
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        if (i < models.length - 1) continue;
        throw new Error('Gemini timed out after 12s. Please try again or type below.');
      }
      throw err;
    }
    clearTimeout(timer);
    if (response.ok) break;
    if ((response.status === 503 || response.status === 429 || response.status === 404) && i < models.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 600));
      continue;
    }
    break;
  }

  if (!response || !response.ok) {
    const status = response?.status || 0;
    const errText = response ? await response.text().catch(() => '') : '';
    if (status === 503) {
      throw new Error('Gemini server is temporarily busy (503). Please try again in a few seconds.');
    }
    throw new Error(`Gemini API error (${status}): ${errText.slice(0, 180) || response?.statusText || 'Request failed'}`);
  }

  const data = await response.json();
  const rawText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) throw new Error('Gemini returned an empty response.');

  const parsed = JSON.parse(rawText);
  const emp = employees.find(e => e.id === parsed.employeeId);
  const rawRows: Array<{ workTypeId?: string; quantity?: number; remarks?: string }> = Array.isArray(parsed.rows) ? parsed.rows : [];
  const rows: VoiceParsedRow[] = rawRows.map(r => {
    const wt = workTypes.find(w => w.id === r.workTypeId);
    return {
      workTypeId: wt?.id || '',
      workTypeName: wt?.name,
      quantity: Math.max(0, Number(r.quantity) || 0),
      remarks: String(r.remarks || '').trim(),
    };
  });

  return {
    transcript: String(parsed.transcript || ''),
    employeeId: emp?.id || '',
    employeeName: emp?.name,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || '')) ? String(parsed.date) : undefined,
    rows,
    engine: 'gemini',
  };
}

export function parseTranscriptLocally({
  transcript,
  employees,
  workTypes,
}: {
  transcript: string;
  employees: VoiceEmployeeOption[];
  workTypes: VoiceWorkTypeOption[];
}): VoiceParseResult {
  const text = transcript.trim();
  const lower = text.toLowerCase();

  // Match employee by full name or token
  let matchedEmp: VoiceEmployeeOption | undefined;
  let bestEmpScore = 0;
  for (const emp of employees) {
    const empLower = emp.name.toLowerCase();
    if (lower.includes(empLower)) {
      if (empLower.length > bestEmpScore) {
        bestEmpScore = empLower.length;
        matchedEmp = emp;
      }
      continue;
    }
    const tokens = empLower.split(/[\s-]+/).filter(t => t.length >= 3);
    for (const tok of tokens) {
      if (lower.includes(tok) && tok.length > bestEmpScore) {
        bestEmpScore = tok.length;
        matchedEmp = emp;
      }
    }
  }

  // Match work type by name or code
  let matchedWt: VoiceWorkTypeOption | undefined;
  let bestWtScore = 0;
  for (const wt of workTypes) {
    const wtLower = wt.name.toLowerCase();
    if (lower.includes(wtLower) && wtLower.length > bestWtScore) {
      bestWtScore = wtLower.length;
      matchedWt = wt;
    } else if (wt.code && lower.includes(wt.code.toLowerCase()) && wt.code.length > bestWtScore) {
      bestWtScore = wt.code.length;
      matchedWt = wt;
    } else {
      const tokens = wtLower.split(/[\s/-]+/).filter(t => t.length >= 3);
      for (const tok of tokens) {
        if (lower.includes(tok) && tok.length > bestWtScore) {
          bestWtScore = tok.length;
          matchedWt = wt;
        }
      }
    }
  }

  // Extract quantity (first reasonable number not part of an employee id/code if possible)
  const numMatches = text.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const quantity = numMatches.length > 0 ? Number(numMatches[0]) : 0;

  return {
    transcript: text,
    employeeId: matchedEmp?.id || '',
    employeeName: matchedEmp?.name,
    rows: [
      {
        workTypeId: matchedWt?.id || '',
        workTypeName: matchedWt?.name,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 0,
        remarks: '',
      },
    ],
    engine: 'browser',
  };
}
