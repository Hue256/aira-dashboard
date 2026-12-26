/**
 * Mission AIRA A27 — Authenticated Sheets & Excel Data Loader
 * Converts 2D row arrays from GET /api/data (and optional local .xlsx/.csv uploads)
 * into canonical 1-object-per-team records with Lead, M2–M4, Mentor, and banking fields.
 */

import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { EVENT_CONFIG } from './mockData.js';

const CATEGORY_ONE = EVENT_CONFIG.categories[0].name; // 'Comet Chase'
const CATEGORY_TWO = EVENT_CONFIG.categories[1].name; // 'Galactic Goal'

/** Exact lookup first, then case-insensitive alphanumeric fallback */
function pickExact(row, exactName, fallbackAliases = [], fallback = '') {
  if (Object.prototype.hasOwnProperty.call(row, exactName)) {
    const val = row[exactName];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  const keys = Object.keys(row);
  const candidates = [exactName, ...fallbackAliases];
  for (const alias of candidates) {
    const target = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const match = keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target);
    if (match !== undefined && row[match] !== null && row[match] !== undefined && String(row[match]).trim() !== '') {
      return String(row[match]).trim();
    }
  }
  return fallback;
}

function parseNumber(val, fallback = 0) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val === null || val === undefined || String(val).trim() === '') return fallback;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

const STATE_ABBREVIATIONS = {
  AP: 'Andhra Pradesh',
  TS: 'Telangana',
  TG: 'Telangana',
  TN: 'Tamil Nadu',
  KA: 'Karnataka',
  KL: 'Kerala',
  MH: 'Maharashtra',
};

export function normalizeState(value) {
  const cleaned = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const abbreviation = cleaned.toUpperCase().replace(/[.\s]/g, '');
  if (STATE_ABBREVIATIONS[abbreviation]) return STATE_ABBREVIATIONS[abbreviation];
  return cleaned
    .toLowerCase()
    .replace(/\b([a-z])/g, (letter) => letter.toUpperCase());
}

export function safeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

/**
 * Masks an Aadhaar number by default for privacy (e.g. "XXXX-XXXX-8812").
 */
export function maskAadhaar(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length < 4) return 'XXXX';
  const last4 = digits.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

/** Formats raw Aadhaar digits as 1234 5678 9012 when revealed */
export function formatAadhaar(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length === 12) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`;
  }
  return String(raw).trim();
}

function normalizeArena(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return CATEGORY_ONE;
  if (s.includes('galactic') || s.includes('goal') || s.includes('gg')) return CATEGORY_TWO;
  if (s.includes('comet') || s.includes('chase') || s.includes('cc')) return CATEGORY_ONE;
  return String(raw).trim();
}

function normalizeSize(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (EVENT_CONFIG.tshirtSizes.includes(s)) return s;
  if (s.startsWith('EX') && s.includes('S')) return 'XS';
  if (s === 'XXS' || s === '2XS') return 'XS';
  if (s === 'XXL' || s === '2XL' || s === 'XXXL') return 'XL';
  if (s === 'SMALL') return 'S';
  if (s === 'MEDIUM') return 'M';
  if (s === 'LARGE') return 'L';
  return 'M';
}

function normalizeGender(raw, accomRaw = '') {
  const g = String(raw || '').trim().toLowerCase();
  if (g.startsWith('f') || g.includes('girl') || g.includes('woman')) return 'Female';
  if (g.startsWith('m') || g.includes('boy') || g.includes('man')) return 'Male';
  const a = String(accomRaw || '').trim().toLowerCase();
  if (a.includes('girl') || a.includes('female') || a.includes('ladies')) return 'Female';
  return 'Male';
}

function normalizeAccom(raw, gender) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'no' || s === 'none' || s.includes('day') || s.includes('local') || s.includes('self') || s === 'n/a' || s === 'not required') {
    return 'Day Scholar';
  }
  if (s.includes('girl') || s.includes('female') || s.includes('women') || s.includes('ladies')) {
    return 'Girls Hostel';
  }
  if (s.includes('boy') || s.includes('male') || s.includes('men') || s.includes('gents')) {
    return 'Boys Hostel';
  }
  if (s.includes('yes') || s.includes('hostel') || s.includes('accom') || s.includes('need') || s.includes('require')) {
    return gender === 'Female' ? 'Girls Hostel' : 'Boys Hostel';
  }
  return 'Day Scholar';
}

function normalizeFood(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('non') || s === 'nv' || s.includes('chicken') || s.includes('meat') || s.includes('egg')) {
    return 'Non-Veg';
  }
  return 'Veg';
}

function derivePaymentStatus({ utrReference, paymentProofUrl, transactionAmount, totalPayable }) {
  const hasRef = Boolean(utrReference || paymentProofUrl);
  if (transactionAmount > 0 && totalPayable > 0) {
    if (Math.abs(transactionAmount - totalPayable) <= 1) return 'Verified';
    if (transactionAmount < totalPayable) return 'Mismatch';
    return 'Verified';
  }
  if (hasRef) return 'Verified';
  return 'Pending';
}

const MEMBER_SPECS = [
  {
    role: 'Lead',
    prefix: 'Lead',
    shirtExact: 'Lead Tshirt Size',
    shirtAliases: ['Lead T-Shirt Size', 'Lead T-Shirt', 'Lead Tshirt'],
  },
  {
    role: 'M2',
    prefix: 'M2',
    shirtExact: 'M2 T-Shirt',
    shirtAliases: ['M2 Tshirt Size', 'M2 T-Shirt Size', 'M2 Tshirt'],
  },
  {
    role: 'M3',
    prefix: 'M3',
    shirtExact: 'M3 T-Shirt',
    shirtAliases: ['M3 Tshirt Size', 'M3 T-Shirt Size', 'M3 Tshirt'],
  },
  {
    role: 'M4',
    prefix: 'M4',
    shirtExact: 'M4 T-Shirt',
    shirtAliases: ['M4 Tshirt Size', 'M4 T-Shirt Size', 'M4 Tshirt'],
  },
];

/**
 * Masks sensitive values for safe screen-sharing/presenting.
 * Detects field type automatically from column header name.
 */
export function isSensitiveHeader(header) {
  const h = String(header || '').trim().toLowerCase();
  if (!h) return false;
  return /account|bank|ifsc|utr|reference|ref\b|transaction id|tx id|payment id|receipt|proof|aadhaar|aadhar|pan\b|passport|phone|mobile|whatsapp|contact|emergency|email|mail|photo|cutout|id image|id proof|college id|folder|drive|url|link/.test(h);
}

export function maskGenericValue(raw, header = '') {
  const str = String(raw ?? '').trim();
  if (!str) return '—';

  const h = String(header || '').trim().toLowerCase();

  // Links / URLs
  if (/^https?:\/\//i.test(str) || /url|link|proof|folder|drive|photo|cutout|id image/.test(h)) {
    return '•••••• (hidden link)';
  }

  // Email
  if (h.includes('email') || h.includes('mail') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
    const at = str.indexOf('@');
    if (at > 0) {
      const local = str.slice(0, at);
      const domain = str.slice(at);
      return `${local[0]}•••${domain}`;
    }
    return '••••@••••';
  }

  // Aadhaar (12 digits)
  if (h.includes('aadhaar') || h.includes('aadhar')) {
    return maskAadhaar(str);
  }

  // Account holder / emergency contact person names
  if (h.includes('holder') || (h.includes('emergency') && h.includes('name'))) {
    return str
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => `${part[0]}${'•'.repeat(Math.min(Math.max(part.length - 1, 2), 5))}`)
      .join(' ');
  }

  // Numbers / phones / account numbers / UTR / IFSC / IDs
  const compact = str.replace(/\s+/g, '');
  if (compact.length <= 4) return '•'.repeat(Math.max(compact.length, 4));
  const last4 = compact.slice(-4);
  if (h.includes('phone') || h.includes('mobile') || h.includes('emergency') || h.includes('whatsapp')) {
    return `••••••${last4}`;
  }
  return `••••${last4}`;
}

/**
 * Converts a 2D array of Google Sheets values (row 0 = headers) into row objects
 * WITHOUT dropping or stripping any column (even trailing or blank-header columns with data).
 */
export function rowsToObjects(values = []) {
  if (!Array.isArray(values) || values.length < 1) return { headers: [], rows: [] };

  // Determine widest row so no extra column beyond row 0 is ever dropped
  const maxCols = values.reduce((max, row) => (Array.isArray(row) ? Math.max(max, row.length) : max), 0);
  const rawHeaderRow = Array.isArray(values[0]) ? values[0] : [];
  const dataRows = values.slice(1).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));

  const headers = [];
  const colIndices = [];
  const usedNames = new Map();

  for (let c = 0; c < maxCols; c++) {
    let key = String(rawHeaderRow[c] ?? '').trim();
    const columnHasData = dataRows.some((r) => String(r[c] ?? '').trim() !== '');
    if (!key) {
      if (!columnHasData) continue; // ignore truly empty trailing column with no header & no data
      key = `Column ${c + 1}`;
    }
    // Deduplicate identical header names so zero columns get overwritten
    const seen = usedNames.get(key) || 0;
    usedNames.set(key, seen + 1);
    const uniqueKey = seen === 0 ? key : `${key} (${seen + 1})`;
    headers.push(uniqueKey);
    colIndices.push(c);
  }

  const rows = dataRows.map((cells) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = cells[colIndices[i]] ?? '';
    }
    return obj;
  });

  return { headers, rows };
}

/**
 * Parses 1-row-per-team Google Sheet / Excel row objects into canonical team objects.
 */
export function normalizeTeams(rawRows = []) {
  return rawRows
    .filter((row) => row && typeof row === 'object' && Object.values(row).some((v) => String(v ?? '').trim() !== ''))
    .map((row, idx) => {
      const registrationId = pickExact(row, 'Registration ID', ['Team ID', 'Reg ID', 'ID'], `AIRA-T${String(idx + 1).padStart(2, '0')}`);
      const submittedAt = pickExact(row, 'Submitted At', ['Timestamp', 'Registered At', 'Submission Date'], '');
      const arena = normalizeArena(pickExact(row, 'Arena', ['Competition', 'Category', 'Event'], CATEGORY_ONE));
      const teamName = pickExact(row, 'Team Name', ['Team', 'Squad'], `Team ${idx + 1}`);
      const college = pickExact(row, 'College', ['Institution', 'University'], 'Unspecified');
      const city = normalizeState(pickExact(row, 'City', ['Town', 'District'], 'Unspecified'));
      const state = normalizeState(pickExact(row, 'State', ['Province', 'Region'], 'Unspecified'));
      const contactEmail = pickExact(row, 'Contact Email', ['Email', 'Team Email', 'Lead Email'], '');

      // Flatten Lead, M2, M3, M4 columns (skip empty slots)
      const members = [];
      let hostelBoys = 0;
      let hostelGirls = 0;
      let dayScholars = 0;

      for (const spec of MEMBER_SPECS) {
        const p = spec.prefix;
        const name = pickExact(row, `${p} Name`, [], '');
        if (!name) continue;

        const rawGender = pickExact(row, `${p} Gender`, [], '');
        const rawAccom = pickExact(row, `${p} Accom`, [`${p} Accommodation`, `${p} Hostel`], 'Day Scholar');
        const gender = normalizeGender(rawGender, rawAccom);
        const accom = normalizeAccom(rawAccom, gender);
        const accomFee = accom === 'Day Scholar' ? 0 : EVENT_CONFIG.accommodationFee;

        if (accom === 'Boys Hostel') hostelBoys += 1;
        else if (accom === 'Girls Hostel') hostelGirls += 1;
        else dayScholars += 1;

        members.push({
          role: spec.role,
          isTeamLead: spec.role === 'Lead',
          name,
          phone: pickExact(row, `${p} Phone`, [`${p} Mobile`, `${p} Contact`], '—'),
          aadhaar: pickExact(row, `${p} Aadhaar`, [`${p} Aadhar`], ''),
          food: normalizeFood(pickExact(row, `${p} Food`, [`${p} Food Preference`, `${p} Diet`], 'Veg')),
          accom,
          accomFee,
          gender,
          tshirtSize: normalizeSize(pickExact(row, spec.shirtExact, spec.shirtAliases, 'M')),
          photoUrl: safeUrl(pickExact(row, `${p} Photo URL`, [`${p} Photo`], '')),
          cutoutUrl: safeUrl(pickExact(row, `${p} Cutout URL`, [`${p} Cutout`], '')),
        });
      }

      // Guarantee squadCount accurately reflects members or sheet value
      const sheetSquad = parseNumber(pickExact(row, 'Squad Count', ['Team Size', 'Members'], ''), 0);
      const squadCount = sheetSquad > 0 ? sheetSquad : (members.length || 3);

      // Derived composition
      const hasMale = members.some((m) => m.gender === 'Male');
      const hasFemale = members.some((m) => m.gender === 'Female');
      const teamComposition = hasMale && hasFemale ? 'Mixed' : hasFemale ? 'All Girls' : 'All Boys';

      // Financials: preserve exact sheet amounts when provided, otherwise compute using AIRA rules
      const regFeeRaw = pickExact(row, 'Reg Fee Total', ['Team Fee', 'Registration Fee'], '');
      const regFeeTotal = regFeeRaw !== '' ? parseNumber(regFeeRaw, squadCount * EVENT_CONFIG.perMemberFee) : squadCount * EVENT_CONFIG.perMemberFee;

      const accomCountRaw = pickExact(row, 'Accom Count', ['Hostel Count'], '');
      const accomCount = accomCountRaw !== '' ? parseNumber(accomCountRaw, hostelBoys + hostelGirls) : (hostelBoys + hostelGirls);

      const accomFeeRaw = pickExact(row, 'Accom Fee Total', ['Hostel Fee Total', 'Accommodation Fee'], '');
      const accomFeeTotal = accomFeeRaw !== '' ? parseNumber(accomFeeRaw, accomCount * EVENT_CONFIG.accommodationFee) : accomCount * EVENT_CONFIG.accommodationFee;

      const totalPayableRaw = pickExact(row, 'Total Payable', ['Payable', 'Grand Total'], '');
      const totalPayable = totalPayableRaw !== '' ? parseNumber(totalPayableRaw, regFeeTotal + accomFeeTotal) : (regFeeTotal + accomFeeTotal);

      const accountHolderName = pickExact(row, 'Account Holder Name', ['Account Holder', 'Payer Name'], '');
      const bankName = pickExact(row, 'Bank Name', ['Bank'], '');
      const transactionDate = pickExact(row, 'Transaction Date', ['Payment Date', 'Tx Date'], '');
      const transactionAmountRaw = pickExact(row, 'Transaction Amount', ['Amount Paid', 'Paid Amount'], '');
      const transactionAmount = transactionAmountRaw !== '' ? parseNumber(transactionAmountRaw, 0) : 0;
      const utrReference = pickExact(row, 'UTR / Reference', ['UTR', 'Reference', 'Transaction ID'], '');
      const paymentProofUrl = safeUrl(pickExact(row, 'Payment Proof URL', ['Payment Proof', 'Receipt URL'], ''));
      const teamDriveFolderUrl = safeUrl(pickExact(row, 'Team Drive Folder URL', ['Drive Folder URL', 'Drive URL'], ''));

      const paymentStatus = derivePaymentStatus({ utrReference, paymentProofUrl, transactionAmount, totalPayable });

      // Mentor
      const mentor = {
        name: pickExact(row, 'Mentor Name', ['Faculty Mentor', 'Guide Name'], ''),
        phone: pickExact(row, 'Mentor Phone', ['Mentor Mobile'], ''),
        email: pickExact(row, 'Mentor Email', ['Mentor Mail'], ''),
        collegeIdImageUrl: safeUrl(pickExact(row, 'Mentor College ID Image URL', ['Mentor College ID', 'Mentor ID URL'], '')),
        designation: pickExact(row, 'Mentor Designation', ['Mentor Role'], ''),
      };

      // Preserve 100% of original raw row key/value pairs without dropping any field
      const raw = {};
      for (const [k, v] of Object.entries(row)) {
        raw[k] = v ?? '';
      }

      return {
        registrationId,
        submittedAt,
        arena,
        teamName,
        college,
        city,
        state,
        contactEmail,
        squadCount,

        regFeeTotal,
        accomCount,
        accomFeeTotal,
        totalPayable,
        accountHolderName,
        bankName,
        transactionDate,
        transactionAmount,
        utrReference,
        paymentProofUrl,
        teamDriveFolderUrl,
        paymentStatus,

        teamComposition,
        hostelBoys,
        hostelGirls,
        dayScholars,
        members,
        mentor,
        raw,
      };
    });
}

function normalizeExpenseCategory(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('venue') || s.includes('hall') || s.includes('arena') || s.includes('stage') || s.includes('rent')) return 'Venue';
  if (s.includes('food') || s.includes('cater') || s.includes('meal') || s.includes('lunch') || s.includes('snack')) return 'Food';
  if (s.includes('shirt') || s.includes('tee') || s.includes('kit') || s.includes('merch') || s.includes('swag') || s.includes('badge')) return 'T-Shirts/Kits';
  if (s.includes('prize') || s.includes('trophy') || s.includes('award') || s.includes('cash')) return 'Prizes';
  return 'Misc';
}

export function normalizeExpenses(rawRows = []) {
  return rawRows
    .filter((row) => row && typeof row === 'object' && Object.values(row).some((v) => String(v ?? '').trim() !== ''))
    .map((row, idx) => ({
      id: pickExact(row, 'ID', ['Expense ID', 'Exp ID'], `EXP-${String(idx + 1).padStart(2, '0')}`),
      category: normalizeExpenseCategory(pickExact(row, 'Category', ['Type', 'Head', 'Bucket'], 'Misc')),
      description: pickExact(row, 'Description', ['Item', 'Title', 'Particulars', 'Details', 'Name'], `Expense Item ${idx + 1}`),
      vendor: pickExact(row, 'Vendor', ['Payee', 'Paid To', 'Supplier'], '—'),
      amount: parseNumber(pickExact(row, 'Amount', ['Cost', 'Price', 'Total', 'Spent'], 0), 0),
      date: pickExact(row, 'Date', ['Paid On', 'Timestamp'], new Date().toISOString().slice(0, 10)).slice(0, 10),
    }))
    .filter((exp) => exp.amount > 0);
}

/**
 * Converts a 2D `values` payload returned by GET /api/data into a dashboard dataset.
 */
export function loadFromApiValues(values = []) {
  const { headers, rows } = rowsToObjects(values);
  const teams = normalizeTeams(rows);
  const totalParticipants = teams.reduce((s, t) => s + t.members.length, 0);

  return {
    teams,
    rawHeaders: headers,
    expenses: [],
    source: {
      type: 'sheet',
      label: 'Live Sheet',
      detail: `${teams.length} teams · ${totalParticipants} participants · ${headers.length} columns`,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  };
}

export async function loadFromFile(file) {
  if (!file) throw new Error('No file selected.');
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    throw new Error('Unsupported format. Upload a .xlsx, .xls, or .csv file.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames?.length) {
    throw new Error('The uploaded file contains no sheets.');
  }

  const expenseSheetName = workbook.SheetNames.find((n) => /exp|spend|budget|cost/i.test(n));
  const teamSheetName =
    workbook.SheetNames.find((n) => /reg|team|participant|response|form/i.test(n) && n !== expenseSheetName) ||
    workbook.SheetNames.find((n) => n !== expenseSheetName) ||
    workbook.SheetNames[0];

  const teamRows = XLSX.utils.sheet_to_json(workbook.Sheets[teamSheetName], { defval: '' });
  const rawHeaders = [];
  const headerSet = new Set();
  for (const row of teamRows) {
    for (const k of Object.keys(row)) {
      if (!headerSet.has(k)) {
        headerSet.add(k);
        rawHeaders.push(k);
      }
    }
  }
  const teams = normalizeTeams(teamRows);
  if (teams.length === 0) {
    throw new Error(`No valid team rows found in sheet "${teamSheetName}".`);
  }

  let expenses = [];
  if (expenseSheetName) {
    const expRows = XLSX.utils.sheet_to_json(workbook.Sheets[expenseSheetName], { defval: '' });
    const parsedExp = normalizeExpenses(expRows);
    if (parsedExp.length > 0) {
      expenses = parsedExp;
    }
  }

  const totalParticipants = teams.reduce((s, t) => s + t.members.length, 0);
  return {
    teams,
    rawHeaders,
    expenses,
    source: {
      type: 'file',
      label: 'Uploaded File',
      detail: `${file.name} · ${teams.length} teams · ${totalParticipants} participants · ${rawHeaders.length} columns`,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      fileName: file.name,
    },
  };
}

/**
 * Exports filtered teams back into the exact flat 1-row-per-team Google Sheet CSV schema.
 */
export function exportTeamsCsv(teams, filename = 'mission-aira-a27-teams.csv') {
  const rows = teams.map((t) => {
    const obj = {
      'Registration ID': t.registrationId,
      'Submitted At': t.submittedAt,
      Arena: t.arena,
      'Team Name': t.teamName,
      College: t.college,
      City: t.city,
      State: t.state,
      'Contact Email': t.contactEmail,
      'Squad Count': t.squadCount,
      'Reg Fee Total': t.regFeeTotal,
      'Accom Count': t.accomCount,
      'Accom Fee Total': t.accomFeeTotal,
      'Total Payable': t.totalPayable,
      'Account Holder Name': t.accountHolderName,
      'Bank Name': t.bankName,
      'Transaction Date': t.transactionDate,
      'Transaction Amount': t.transactionAmount,
      'UTR / Reference': t.utrReference,
      'Payment Proof URL': t.paymentProofUrl,
      'Team Drive Folder URL': t.teamDriveFolderUrl,
    };

    for (const spec of MEMBER_SPECS) {
      const m = t.members.find((mem) => mem.role === spec.role);
      const p = spec.prefix;
      obj[`${p} Name`] = m?.name || '';
      obj[`${p} Phone`] = m?.phone || '';
      obj[`${p} Aadhaar`] = m ? maskAadhaar(m.aadhaar) : '';
      obj[`${p} Food`] = m?.food || '';
      obj[`${p} Accom`] = m?.accom || '';
      obj[`${p} Gender`] = m?.gender || '';
      obj[spec.shirtExact] = m?.tshirtSize || '';
      obj[`${p} Photo URL`] = m?.photoUrl || '';
      obj[`${p} Cutout URL`] = m?.cutoutUrl || '';
    }

    obj['Mentor Name'] = t.mentor?.name || '';
    obj['Mentor Phone'] = t.mentor?.phone || '';
    obj['Mentor Email'] = t.mentor?.email || '';
    obj['Mentor College ID Image URL'] = t.mentor?.collegeIdImageUrl || '';
    obj['Mentor Designation'] = t.mentor?.designation || '';
    return obj;
  });

  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
