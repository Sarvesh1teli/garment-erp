import { getStoredGeminiApiKey } from './voiceWorkEntry';

export type ExtractedWorkRate = {
  name: string;
  rate: number;
  unit: 'Piece' | 'Meter';
  section: string;
};

export function compressImageToDataUrl(file: File, maxDim = 1600, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function readImageOrPdfToDataUrl(file: File): Promise<string> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 10 * 1024 * 1024) {
      return Promise.reject(new Error('PDF file must be 10 MB or smaller.'));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.onload = () => {
        const raw = String(reader.result || '');
        const idx = raw.indexOf(',');
        if (idx === -1) {
          reject(new Error('Invalid PDF file.'));
          return;
        }
        resolve(`data:application/pdf;base64,${raw.slice(idx + 1)}`);
      };
      reader.readAsDataURL(file);
    });
  }
  return compressImageToDataUrl(file);
}

export async function extractWorkRatesFromImage(
  dataUrl: string,
  explicitApiKey?: string,
): Promise<ExtractedWorkRate[]> {
  const apiKey = (explicitApiKey ?? getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Add it in Settings -> Garment Details (or paste it below).');
  }
  const m = /^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error('Upload a valid PNG, JPG, or PDF file.');
  const [, mimeType, base64Data] = m;

  const prompt = [
    'Extract every garment work operation and its rate from this rate sheet image.',
    'Return ONLY valid JSON with this exact shape: {"items":[{"name":"...","rate":1.5,"section":"..."}]}',
    'Rules:',
    '- Keep exact item names (clean readable text); do not invent items.',
    '- rate must be a number (e.g., 1.5, 0.6, 2.3). Skip rows with no numeric rate.',
    '- section is the nearest group heading above the row or empty string.',
  ].join('\n');

  const model = 'gemini-3.5-flash-lite';
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    },
  );
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(body?.error?.message || `Gemini API request failed (${resp.status}).`);
  }

  const rawText =
    body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  let parsed: { items?: Array<{ name?: unknown; rate?: unknown; section?: unknown }> };
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse Gemini AI response into work items.');
  }

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  return rawItems
    .map((item): ExtractedWorkRate | null => {
      const name = String(item?.name || '').trim().slice(0, 120);
      const rate = Number(item?.rate);
      if (!name || !Number.isFinite(rate) || rate < 0) return null;
      return {
        name,
        rate: Math.round(rate * 100) / 100,
        unit: 'Piece',
        section: String(item?.section || '').trim().slice(0, 120),
      };
    })
    .filter((item): item is ExtractedWorkRate => item !== null);
}

export type ExtractedWorkSheetRow = {
  employeeId: string;
  employeeName: string;
  workTypeId: string;
  workTypeLabel: string;
  quantity: number;
  remarks: string;
};

export async function extractWorkSheetEntriesFromImage(
  dataUrl: string,
  employees: Array<{ id: string; name: string }>,
  workTypes: Array<{ id: string; code?: string; name: string }>,
  explicitApiKey?: string,
): Promise<ExtractedWorkSheetRow[]> {
  const apiKey = (explicitApiKey ?? getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Add it in Settings -> Garment Details (or paste it below).');
  }
  const m = /^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error('Upload a valid PNG, JPG, or PDF file.');
  const [, mimeType, base64Data] = m;

  const staffRef = employees.map(e => `${e.id}: ${e.name}`).join(', ');
  const workRef = workTypes.map(w => `${w.code || w.id}: ${w.name}`).join(', ');
  const prompt = [
    'Read this filled Daily Work Entry Sheet photo and extract every non-zero handwritten quantity.',
    `Known Staff: ${staffRef}`,
    `Known Work Types: ${workRef}`,
    'Return ONLY valid JSON with this exact shape:',
    '{"entries":[{"employeeId":"EMP-001","employeeName":"...","workCode":"...","workName":"...","quantity":25,"remarks":""}]}',
    'Rules:',
    '- Only include rows/slots with a positive numeric quantity > 0.',
    '- Match employeeId and workCode/workName to the Known Staff and Known Work Types lists whenever possible.',
  ].join('\n');

  const model = 'gemini-3.5-flash-lite';
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    },
  );
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(body?.error?.message || `Gemini API request failed (${resp.status}).`);
  }
  const rawText =
    body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  let parsed: {
    entries?: Array<{
      employeeId?: unknown;
      employeeName?: unknown;
      workCode?: unknown;
      workName?: unknown;
      quantity?: unknown;
      remarks?: unknown;
    }>;
  };
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse Gemini AI response into work entries.');
  }

  const rawEntries = Array.isArray(parsed?.entries) ? parsed.entries : [];
  return rawEntries
    .map((row): ExtractedWorkSheetRow | null => {
      const qty = Number(row?.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return null;
      const empIdRaw = String(row?.employeeId || '').trim().toLowerCase();
      const empNameRaw = String(row?.employeeName || '').trim().toLowerCase();
      const emp =
        employees.find(e => e.id.toLowerCase() === empIdRaw) ||
        employees.find(e => e.name.trim().toLowerCase() === empNameRaw) ||
        employees.find(e => empNameRaw && e.name.toLowerCase().includes(empNameRaw));
      const codeRaw = String(row?.workCode || '').trim().toLowerCase();
      const workNameRaw = String(row?.workName || '').trim().toLowerCase();
      const wt =
        workTypes.find(w => (w.code || '').toLowerCase() === codeRaw || w.id.toLowerCase() === codeRaw) ||
        workTypes.find(w => w.name.trim().toLowerCase() === workNameRaw) ||
        workTypes.find(w => workNameRaw && w.name.toLowerCase().includes(workNameRaw));
      return {
        employeeId: emp?.id || '',
        employeeName: emp?.name || String(row?.employeeName || row?.employeeId || ''),
        workTypeId: wt?.id || '',
        workTypeLabel: wt ? `${wt.code || ''} ${wt.name}`.trim() : String(row?.workName || row?.workCode || ''),
        quantity: Math.round(qty * 100) / 100,
        remarks: String(row?.remarks || '').trim(),
      };
    })
    .filter((row): row is ExtractedWorkSheetRow => row !== null);
}
