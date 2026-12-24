import * as XLSX from 'xlsx';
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
  date: string;
  employeeId: string;
  employeeName: string;
  workTypeId: string;
  workTypeLabel: string;
  quantity: number;
  remarks: string;
  highQty?: boolean;
};

export async function extractWorkSheetEntriesFromImage(
  dataUrl: string,
  employees: Array<{ id: string; name: string }>,
  workTypes: Array<{ id: string; code?: string; name: string }>,
  explicitApiKey?: string,
  defaultDate?: string,
): Promise<ExtractedWorkSheetRow[]> {
  const apiKey = (explicitApiKey ?? getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Add it in Settings -> Garment Details (or paste it below).');
  }
  const m = /^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error('Upload a valid PNG, JPG, or PDF file.');
  const [, mimeType, base64Data] = m;

  const fallbackDate = /^\d{4}-\d{2}-\d{2}$/.test(String(defaultDate || ''))
    ? String(defaultDate)
    : new Date().toISOString().slice(0, 10);
  const staffRef = employees.map(e => `${e.id}: ${e.name}`).join(', ');
  const workRef = workTypes.map(w => `${w.code || w.id}: ${w.name}`).join(', ');
  const prompt = [
    'Read this filled Daily Work Entry Sheet photo/PDF and extract every non-zero handwritten work entry.',
    `Default date if a date header is not visible: ${fallbackDate}`,
    `Known Staff: ${staffRef}`,
    `Known Work Types: ${workRef}`,
    'Return ONLY valid JSON with this exact shape:',
    '{"entries":[{"date":"YYYY-MM-DD","employeeId":"EMP-001","employeeName":"...","workCode":"...","workName":"...","quantity":25,"remarks":""}]}',
    'Rules:',
    '- Dates on the sheet are in Indian DD/MM/YYYY or DD-MM-YYYY format (DAY first, MONTH second). Always output YYYY-MM-DD (e.g. 05/12/2026 -> "2026-12-05").',
    '- If a cell has multiple CODE:QTY pairs (e.g. "16:77, 4:40" or "WK016:77"), output one JSON entry per operation.',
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
      date?: unknown;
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
      const codeNum = codeRaw.replace(/^(work|wrk|wk)[-\s]*/i, '').replace(/^0+/, '');
      const workNameRaw = String(row?.workName || '').trim().toLowerCase();
      const wt =
        workTypes.find(w => (w.code || '').toLowerCase() === codeRaw || w.id.toLowerCase() === codeRaw) ||
        (codeNum
          ? workTypes.find(
              w =>
                (w.code || '').toLowerCase().replace(/^(work|wrk|wk)[-\s]*/i, '').replace(/^0+/, '') === codeNum,
            )
          : undefined) ||
        workTypes.find(w => w.name.trim().toLowerCase() === workNameRaw) ||
        workTypes.find(w => workNameRaw && w.name.toLowerCase().includes(workNameRaw));
      const rowDate = /^\d{4}-\d{2}-\d{2}$/.test(String(row?.date || ''))
        ? String(row?.date)
        : fallbackDate;
      const roundedQty = Math.round(qty * 100) / 100;
      return {
        date: rowDate,
        employeeId: emp?.id || '',
        employeeName: emp?.name || String(row?.employeeName || row?.employeeId || ''),
        workTypeId: wt?.id || '',
        workTypeLabel: wt ? `${wt.code || ''} ${wt.name}`.trim() : String(row?.workName || row?.workCode || ''),
        quantity: roundedQty,
        remarks: String(row?.remarks || '').trim(),
        highQty: roundedQty >= 5000,
      };
    })
    .filter((row): row is ExtractedWorkSheetRow => row !== null);
}

export function isSpreadsheetFile(file: File): boolean {
  return /\.(xlsx|xls|csv)$/i.test(file.name) ||
    [
      'text/csv',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ].includes(file.type);
}

export async function parseWorkRatesFromSpreadsheet(file: File): Promise<ExtractedWorkRate[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const pick = (obj: Record<string, unknown>, keys: string[]): string => {
    for (const [k, v] of Object.entries(obj)) {
      const norm = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (keys.some(alias => norm === alias || norm.includes(alias))) {
        const s = String(v ?? '').trim();
        if (s) return s;
      }
    }
    return '';
  };
  return rows
    .map((r): ExtractedWorkRate | null => {
      const name = pick(r, ['worktype', 'operation', 'workname', 'item', 'name']).slice(0, 120);
      const rateRaw = pick(r, ['rate', 'price', 'amount', 'wage']).replace(/[^0-9.]/g, '');
      const rate = Number(rateRaw);
      if (!name || !Number.isFinite(rate) || rate < 0) return null;
      const unitRaw = pick(r, ['unit', 'uom']).toLowerCase();
      return {
        name,
        rate: Math.round(rate * 100) / 100,
        unit: unitRaw.includes('meter') ? 'Meter' : 'Piece',
        section: '',
      };
    })
    .filter((x): x is ExtractedWorkRate => x !== null);
}

export function exportWorkTypesToExcel(
  workTypes: Array<{ id: string; code?: string; name: string; rate: number; unit: string; status: string }>,
) {
  const data = workTypes.map(w => ({
    Code: w.code || w.id,
    'Work Type': w.name,
    Rate: w.rate,
    Unit: w.unit,
    Status: w.status,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Work Types');
  XLSX.writeFile(wb, 'work-types.xlsx');
}

export type ExtractedStaffItem = {
  name: string;
  mobile: string;
  role: string;
  salaryType: 'Piece Rate' | 'Daily Wage' | 'Fixed Monthly';
  rate: number;
  joiningDate: string;
  bankName: string;
  ifscCode: string;
  accountNumber: string;
};

function normalizeSalaryTypeValue(raw: unknown): 'Piece Rate' | 'Daily Wage' | 'Fixed Monthly' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('month') || s.includes('fixed')) return 'Fixed Monthly';
  if (s.includes('daily') || s.includes('wage')) return 'Daily Wage';
  return 'Piece Rate';
}

export async function extractStaffFromImage(
  dataUrl: string,
  explicitApiKey?: string,
): Promise<ExtractedStaffItem[]> {
  const apiKey = (explicitApiKey ?? getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Enter your Gemini API key below.');
  }
  const m = /^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error('Upload a valid PNG, JPG, or PDF file.');
  const [, mimeType, base64Data] = m;

  const prompt = [
    'Extract all staff/employee records from this image or PDF.',
    'Return ONLY valid JSON with this exact shape:',
    '{"staff":[{"name":"...","mobile":"9876543210","role":"Tailor","salaryType":"Piece Rate","rate":0,"joiningDate":"2026-12-01","bankName":"","ifscCode":"","accountNumber":""}]}',
    'Rules:',
    '- salaryType must be one of: "Piece Rate", "Daily Wage", "Fixed Monthly".',
    '- role should be one of: "Tailor", "Helper", "Cutting Master", "Finishing / Packing", "Supervisor", "Accountant", "Other".',
    '- rate is daily rate (for Daily Wage) or monthly salary (for Fixed Monthly), or 0 for Piece Rate.',
    '- Keep joiningDate in YYYY-MM-DD if present, else empty string.',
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
  let parsed: { staff?: Array<Record<string, unknown>> };
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse Gemini AI response into staff records.');
  }

  const rows = Array.isArray(parsed?.staff) ? parsed.staff : [];
  return rows
    .map((r): ExtractedStaffItem | null => {
      const name = String(r?.name || '').trim().slice(0, 100);
      if (!name) return null;
      const rateNum = Number(r?.rate || 0);
      return {
        name,
        mobile: String(r?.mobile || '').replace(/\D/g, '').slice(0, 10),
        role: String(r?.role || 'Tailor').trim() || 'Tailor',
        salaryType: normalizeSalaryTypeValue(r?.salaryType),
        rate: Number.isFinite(rateNum) && rateNum >= 0 ? Math.round(rateNum * 100) / 100 : 0,
        joiningDate: String(r?.joiningDate || '').trim(),
        bankName: String(r?.bankName || '').trim(),
        ifscCode: String(r?.ifscCode || '').trim().toUpperCase(),
        accountNumber: String(r?.accountNumber || '').trim(),
      };
    })
    .filter((x): x is ExtractedStaffItem => x !== null);
}

export async function parseStaffFromSpreadsheet(file: File): Promise<ExtractedStaffItem[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const pick = (obj: Record<string, unknown>, keys: string[]): string => {
    for (const [k, v] of Object.entries(obj)) {
      const norm = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (keys.some(alias => norm === alias || norm.includes(alias))) {
        const s = String(v ?? '').trim();
        if (s) return s;
      }
    }
    return '';
  };
  return rows
    .map((r): ExtractedStaffItem | null => {
      const name = pick(r, ['staffname', 'employeename', 'name', 'staff']).slice(0, 100);
      if (!name) return null;
      const rateRaw = pick(r, ['rate', 'salary', 'monthlysalary', 'dailyrate', 'wage']).replace(/[^0-9.]/g, '');
      const rateNum = Number(rateRaw || 0);
      return {
        name,
        mobile: pick(r, ['mobile', 'phone', 'contact']).replace(/\D/g, '').slice(0, 10),
        role: pick(r, ['role', 'type', 'designation']) || 'Tailor',
        salaryType: normalizeSalaryTypeValue(pick(r, ['salarytype', 'paytype'])),
        rate: Number.isFinite(rateNum) && rateNum >= 0 ? Math.round(rateNum * 100) / 100 : 0,
        joiningDate: pick(r, ['joiningdate', 'joined', 'date']),
        bankName: pick(r, ['bankname', 'bank']),
        ifscCode: pick(r, ['ifsc', 'ifsccode']).toUpperCase(),
        accountNumber: pick(r, ['accountnumber', 'accountno', 'account']),
      };
    })
    .filter((x): x is ExtractedStaffItem => x !== null);
}

export function exportStaffToExcel(
  employees: Array<{
    id: string;
    name: string;
    type?: string;
    mobile?: string;
    salaryType?: string;
    dailyRate?: number;
    monthlySalary?: number;
    joiningDate?: string;
    status?: string;
    bankName?: string;
    ifscCode?: string;
    accountNumber?: string;
  }>,
) {
  const data = employees.map(e => ({
    ID: e.id,
    'Staff Name': e.name,
    Role: e.type || 'Tailor',
    Mobile: e.mobile || '',
    'Salary Type': e.salaryType || 'Piece Rate',
    Rate:
      e.salaryType === 'Daily Wage'
        ? e.dailyRate || 0
        : e.salaryType === 'Fixed Monthly'
          ? e.monthlySalary || 0
          : 0,
    'Joining Date': e.joiningDate || '',
    Status: e.status || 'Active',
    'Bank Name': e.bankName || '',
    'IFSC Code': e.ifscCode || '',
    'Account Number': e.accountNumber || '',
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Staff Master');
  XLSX.writeFile(wb, 'staff-master.xlsx');
}
