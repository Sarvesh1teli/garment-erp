import type { SalaryType } from './types';

export type VoiceStaffRole =
  | 'Staff'
  | 'Tailor'
  | 'Helper'
  | 'Cutting Master'
  | 'Finishing / Packing'
  | 'Supervisor'
  | 'Accountant'
  | 'Other';

export type VoiceStaffEntryItem = {
  name: string;
  type: VoiceStaffRole;
  mobile: string;
  salaryType: SalaryType;
  monthlySalary: number;
  dailyRate: number;
  joiningDate: string;
  address: string;
};

export type VoiceStaffParseResult = {
  transcript: string;
  items: VoiceStaffEntryItem[];
  engine: 'gemini' | 'local';
};

const VALID_ROLES: VoiceStaffRole[] = [
  'Staff',
  'Tailor',
  'Helper',
  'Cutting Master',
  'Finishing / Packing',
  'Supervisor',
  'Accountant',
  'Other',
];

function normalizeRole(raw: string): VoiceStaffRole {
  const lower = String(raw || '').toLowerCase().trim();
  if (!lower) return 'Staff';
  const exact = VALID_ROLES.find(r => r.toLowerCase() === lower);
  if (exact) return exact;
  if (/cutting|master/.test(lower)) return 'Cutting Master';
  if (/tailor|silai|stitch/.test(lower)) return 'Tailor';
  if (/helper/.test(lower)) return 'Helper';
  if (/finish|pack/.test(lower)) return 'Finishing / Packing';
  if (/supervis/.test(lower)) return 'Supervisor';
  if (/account/.test(lower)) return 'Accountant';
  return 'Staff';
}

function normalizeSalaryType(raw: string): SalaryType {
  const lower = String(raw || '').toLowerCase().trim();
  if (/fixed|month/.test(lower)) return 'Fixed Monthly';
  if (/daily|wage|day/.test(lower)) return 'Daily Wage';
  return 'Piece Rate';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read audio'));
    reader.readAsDataURL(blob);
  });
}

export async function parseVoiceStaffWithGemini({
  audioBlob,
  mimeType,
  apiKey,
  langHint,
  units,
}: {
  audioBlob: Blob;
  mimeType: string;
  apiKey: string;
  langHint?: string;
  units?: string[];
}): Promise<VoiceStaffParseResult> {
  const base64Audio = await blobToBase64(audioBlob);
  const langNote =
    langHint === 'kn-IN'
      ? ' (likely Kannada / Kanglish)'
      : langHint === 'hi-IN'
      ? ' (likely Hindi / Hinglish)'
      : langHint === 'en-IN'
      ? ' (likely Indian English)'
      : '';
  const unitNote = units && units.length ? `\nAvailable Units: ${units.join(', ')}` : '';
  const today = new Date().toISOString().slice(0, 10);

  const prompt = `You are an assistant for a garment factory ERP in India.
The user is speaking to add one or MULTIPLE staff members in Hindi, Hinglish, Kannada, Kanglish, or English${langNote}.
Listen to the audio and extract EVERY staff member mentioned. Today is ${today}.
Allowed roles: ${VALID_ROLES.join(', ')}
Allowed salaryType: Piece Rate, Fixed Monthly, Daily Wage${unitNote}

Return ONLY valid JSON matching:
{"transcript":"...","items":[{"name":"...","type":"Staff","mobile":"","salaryType":"Piece Rate","monthlySalary":0,"dailyRate":0,"joiningDate":"","address":""}]}`;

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
  const rawItems: Array<Record<string, unknown>> = Array.isArray(parsed.items) ? parsed.items : [];
  const items: VoiceStaffEntryItem[] = rawItems
    .map(item => {
      const salaryType = normalizeSalaryType(String(item.salaryType || 'Piece Rate'));
      const rawDate = String(item.joiningDate || '').trim();
      return {
        name: String(item.name || '').trim(),
        type: normalizeRole(String(item.type || 'Staff')),
        mobile: String(item.mobile || '').replace(/\s+/g, '').trim(),
        salaryType,
        monthlySalary: salaryType === 'Fixed Monthly' ? Math.max(0, Number(item.monthlySalary) || 0) : 0,
        dailyRate: salaryType === 'Daily Wage' ? Math.max(0, Number(item.dailyRate) || 0) : 0,
        joiningDate: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '',
        address: String(item.address || '').trim(),
      };
    })
    .filter(item => item.name.length > 0);

  return {
    transcript: String(parsed.transcript || ''),
    items,
    engine: 'gemini',
  };
}

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function extractJoiningDate(text: string): { joiningDate: string; cleaned: string } {
  let working = text;
  const isoMatch = working.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    return { joiningDate: isoMatch[1], cleaned: working.replace(isoMatch[0], ' ') };
  }
  const dmyMatch = working.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return { joiningDate: `${year}-${month}-${day}`, cleaned: working.replace(dmyMatch[0], ' ') };
    }
  }
  if (/\byesterday\b|\bkal\b|\bninne\b/i.test(working)) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return {
      joiningDate: d.toISOString().slice(0, 10),
      cleaned: working.replace(/\b(yesterday|kal|ninne)\b/gi, ' '),
    };
  }
  if (/\btoday\b|\baaj\b|\bivattu\b/i.test(working)) {
    return {
      joiningDate: new Date().toISOString().slice(0, 10),
      cleaned: working.replace(/\b(today|aaj|ivattu)\b/gi, ' '),
    };
  }
  return { joiningDate: '', cleaned: working };
}

function parseSingleStaffSegment(segment: string): VoiceStaffEntryItem | null {
  let working = segment.trim();
  if (!working) return null;

  const dateParsed = extractJoiningDate(working);
  const joiningDate = dateParsed.joiningDate;
  working = dateParsed.cleaned;

  // Extract 10-digit mobile number if spoken (allow spaces inside digits)
  let mobile = '';
  const compactDigits = working.replace(/(\d)\s+(?=\d)/g, '$1');
  const mobileMatch = compactDigits.match(/\b([6-9]\d{9}|\d{10})\b/);
  if (mobileMatch) {
    mobile = mobileMatch[1];
    working = compactDigits.replace(mobileMatch[0], ' ');
  }

  // Detect role
  let type: VoiceStaffRole = 'Staff';
  const rolePatterns: Array<[RegExp, VoiceStaffRole]> = [
    [/\bcutting\s*master\b/i, 'Cutting Master'],
    [/\bfinishing\s*\/?\s*packing\b|\bpacking\b|\bfinishing\b/i, 'Finishing / Packing'],
    [/\bcutting\b/i, 'Cutting Master'],
    [/\btailor\b|\bsilai\b/i, 'Tailor'],
    [/\bhelper\b/i, 'Helper'],
    [/\bsupervisor\b/i, 'Supervisor'],
    [/\baccountant\b/i, 'Accountant'],
    [/\bstaff\b/i, 'Staff'],
  ];
  for (const [re, role] of rolePatterns) {
    if (re.test(working)) {
      type = role;
      working = working.replace(re, ' ');
      break;
    }
  }

  // Detect salary type and amount
  let salaryType: SalaryType = 'Piece Rate';
  let monthlySalary = 0;
  let dailyRate = 0;

  if (/\bfixed\b|\bmonthly\b|\bmonth\b|\bsalary\b/i.test(working)) {
    salaryType = 'Fixed Monthly';
    const amtMatch = working.match(/\b(\d{3,6})\b/);
    if (amtMatch) {
      monthlySalary = Number(amtMatch[1]) || 0;
      working = working.replace(amtMatch[0], ' ');
    }
  } else if (/\bdaily\b|\bwage\b|\bper\s*day\b/i.test(working)) {
    salaryType = 'Daily Wage';
    const amtMatch = working.match(/\b(\d{2,5})\b/);
    if (amtMatch) {
      dailyRate = Number(amtMatch[1]) || 0;
      working = working.replace(amtMatch[0], ' ');
    }
  } else if (/\bpiece\s*rate\b|\bpiece\b/i.test(working)) {
    salaryType = 'Piece Rate';
  }

  // Clean filler keywords
  working = working
    .replace(/\b(add|new|employee|mobile|phone|number|no|fixed|monthly|month|salary|daily|wage|per|day|piece|rate|rs|rupees|joining|joined|date|on)\b/gi, ' ')
    .replace(/[^a-zA-Z\u0900-\u097F\u0C80-\u0CFF\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!working) return null;
  const name = /^[a-zA-Z\s.-]+$/.test(working) ? toTitleCase(working) : working;

  return {
    name,
    type,
    mobile,
    salaryType,
    monthlySalary,
    dailyRate,
    joiningDate,
    address: '',
  };
}

export function parseStaffTranscriptLocally(transcript: string): VoiceStaffParseResult {
  const text = transcript.trim();
  if (!text) {
    return { transcript: '', items: [], engine: 'local' };
  }
  const segments = text
    .split(/[,;\n]+|\s+(?:and|aur|mattu|next)\s+/i)
    .map(s => s.trim())
    .filter(Boolean);

  const items = segments
    .map(parseSingleStaffSegment)
    .filter((item): item is VoiceStaffEntryItem => item !== null);

  return {
    transcript: text,
    items,
    engine: 'local',
  };
}
