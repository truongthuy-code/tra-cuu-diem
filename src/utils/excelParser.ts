import * as XLSX from 'xlsx';
import type {
  GradeRowItem,
  ParsedSheetResult,
  ParsedStudentRow,
  ParsedWorkbookResult,
} from '../types/gradebook';

const KNOWN_SUBJECT_FORMATTING: Record<string, string> = {
  'tin học': 'Tin học',
  'tin hoc': 'Tin học',
  'toán': 'Toán',
  'toán học': 'Toán học',
  'ngữ văn': 'Ngữ văn',
  'vật lí': 'Vật lí',
  'vật lý': 'Vật lý',
  'hóa học': 'Hóa học',
  'hoá học': 'Hóa học',
  'sinh học': 'Sinh học',
  'lịch sử': 'Lịch sử',
  'địa lí': 'Địa lí',
  'địa lý': 'Địa lý',
  'tiếng anh': 'Tiếng Anh',
  'ngoại ngữ': 'Ngoại ngữ',
  'ngoại ngữ 1': 'Ngoại ngữ 1',
  'gdcd': 'GDCD',
  'giáo dục công dân': 'Giáo dục công dân',
  'gdkt&pl': 'GDKT&PL',
  'giáo dục kinh tế và pháp luật': 'Giáo dục kinh tế và pháp luật',
  'công nghệ': 'Công nghệ',
  'gdqp-an': 'GDQP-AN',
  'gdqp&an': 'GDQP&AN',
  'giáo dục quốc phòng và an ninh': 'Giáo dục quốc phòng và an ninh',
  'giáo dục thể chất': 'Giáo dục thể chất',
  'thể dục': 'Thể dục',
  'âm nhạc': 'Âm nhạc',
  'mỹ thuật': 'Mỹ thuật',
  'mĩ thuật': 'Mĩ thuật',
  'khoa học tự nhiên': 'Khoa học tự nhiên',
  'lịch sử và địa lí': 'Lịch sử và Địa lí',
  'hoạt động trải nghiệm': 'Hoạt động trải nghiệm',
};

function normalizeSubjectName(raw: string): string {
  const cleaned = raw.replace(/^môn\s*:?\s*/i, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Chưa rõ môn';
  const lower = cleaned.toLowerCase();
  if (KNOWN_SUBJECT_FORMATTING[lower]) {
    return KNOWN_SUBJECT_FORMATTING[lower];
  }
  // If all uppercase (e.g. "TIN HỌC"), convert to clean Vietnamese sentence case
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 4) {
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return cleaned;
}

function normalizeSemester(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  const lower = cleaned.toLowerCase();
  if (lower.includes('cả năm') || lower.includes('ca nam')) return 'Cả năm';
  if (/học\s*k[ỳì]\s*2|hk\s*2|hk\s*ii/i.test(cleaned)) return 'Học kỳ 2';
  if (/học\s*k[ỳì]\s*1|hk\s*1|hk\s*i\b/i.test(cleaned)) return 'Học kỳ 1';
  if (!cleaned) return 'Học kỳ 1';
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function normalizeAcademicYear(raw: string): string {
  const match = raw.match(/(\d{4})\s*[-–/]\s*(\d{4})/);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }
  const currentYear = new Date().getFullYear();
  return `${currentYear - 1}-${currentYear}`;
}

function getRowText(sheet: XLSX.WorkSheet, rowIndex: number, maxCols = 14): string {
  const parts: string[] = [];
  for (let col = 0; col < maxCols; col++) {
    const addr = XLSX.utils.encode_cell({ r: rowIndex, c: col });
    const cell = sheet[addr];
    if (cell && cell.v !== undefined && cell.v !== null) {
      const text = String(cell.w ?? cell.v).trim();
      if (text) parts.push(text);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function parseTitleMetadata(sheet: XLSX.WorkSheet, sheetName: string) {
  // Primary location: Row 3 (index 2), Col A
  let titleLine = getRowText(sheet, 2);

  // Fallback scan rows 0..4 if row 3 is empty
  if (!titleLine || (!/môn/i.test(titleLine) && !/năm học/i.test(titleLine))) {
    for (let r = 0; r <= 4; r++) {
      const candidate = getRowText(sheet, r);
      if (/bảng điểm|môn|học k[ỳì]|năm học/i.test(candidate)) {
        titleLine = candidate;
        break;
      }
    }
  }

  let subjectName = '';
  let semester = '';
  let academicYear = '';

  // Pattern: "BẢNG ĐIỂM CHI TIẾT - MÔN TIN HỌC - HỌC KỲ 1 - NĂM HỌC 2022-2023"
  const yearMatch = titleLine.match(/năm\s*học\s*:?\s*(\d{4}\s*[-–/]\s*\d{4})/i) ||
    titleLine.match(/(\d{4}\s*[-–/]\s*\d{4})/);
  if (yearMatch) {
    academicYear = normalizeAcademicYear(yearMatch[1]);
  }

  const semMatch = titleLine.match(/(học\s*k[ỳì]\s*(?:1|2|i{1,2})|cả\s*năm|hk\s*(?:1|2|i{1,2}))/i);
  if (semMatch) {
    semester = normalizeSemester(semMatch[1]);
  }

  const subjectMatch = titleLine.match(
    /môn\s*:?\s*([^-–|]+?)(?=\s*[-–|]\s*(?:học\s*k[ỳì]|hk|cả\s*năm|năm\s*học)|$)/i
  );
  if (subjectMatch) {
    subjectName = normalizeSubjectName(subjectMatch[1]);
  } else {
    // Fallback: split by "-" or "–"
    const segments = titleLine.split(/\s*[-–|]\s*/);
    const monSeg = segments.find((s) => /^môn\b/i.test(s.trim()));
    if (monSeg) {
      subjectName = normalizeSubjectName(monSeg);
    }
  }

  if (!subjectName) {
    // Fallback from sheet name like "tin_hoc_12_10"
    const fromSheet = sheetName
      .replace(/_\d+[_/a-zA-Z0-9]*$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    subjectName = fromSheet ? normalizeSubjectName(fromSheet) : 'Chưa rõ môn';
  }

  return {
    rawTitleLine: titleLine,
    subjectName,
    semester: semester || 'Học kỳ 1',
    academicYear: academicYear || normalizeAcademicYear(''),
  };
}

function parseClassMetadata(sheet: XLSX.WorkSheet, sheetName: string) {
  // Primary location: Row 4 (index 3), Col A
  let classLine = getRowText(sheet, 3);

  if (!classLine || !/lớp/i.test(classLine)) {
    for (let r = 1; r <= 5; r++) {
      const candidate = getRowText(sheet, r);
      if (/lớp\s*:?/i.test(candidate)) {
        classLine = candidate;
        break;
      }
    }
  }

  let className = '';
  // Pattern: "Khối 12 - Lớp 12/10" or "Lớp: 12A1"
  const classMatch = classLine.match(/lớp\s*:?\s*([A-Za-z0-9/_.\-]+(?:\s+[A-Za-z0-9/_.\-]+)?)/i);
  if (classMatch) {
    className = classMatch[1].trim();
  } else {
    // Fallback from sheet name like "tin_hoc_12_10" -> "12/10"
    const sheetMatch = sheetName.match(/(\d{1,2})[_/-]([A-Za-z0-9]+)$/);
    if (sheetMatch) {
      className = `${sheetMatch[1]}/${sheetMatch[2]}`;
    } else {
      className = sheetName.trim();
    }
  }

  return {
    rawClassLine: classLine,
    className,
  };
}

function getCell(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): XLSX.CellObject | undefined {
  return sheet[XLSX.utils.encode_cell({ r: rowIndex, c: colIndex })];
}

/**
 * Extract Student Code (Column B / index 1) safely as a trimmed string:
 * preserves leading zeros and avoids scientific notation (e.g. 2.30486E+09).
 */
function extractStudentCode(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): string {
  const cell = getCell(sheet, rowIndex, colIndex);
  if (!cell || cell.v === undefined || cell.v === null) return '';

  if (cell.t === 's') {
    return String(cell.v).trim();
  }

  if (cell.t === 'n') {
    const formatted = typeof cell.w === 'string' ? cell.w.trim() : '';
    // If formatted text has leading zero and only digits, keep leading zeros
    if (formatted && /^0\d+$/.test(formatted)) {
      return formatted;
    }
    // If formatted text is plain digits without scientific notation
    if (formatted && /^\d+$/.test(formatted)) {
      return formatted;
    }
    // Convert numeric value cleanly without scientific notation
    if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      return Math.round(cell.v).toLocaleString('en-US', { useGrouping: false });
    }
  }

  return String(cell.w ?? cell.v).trim();
}

function extractTextCell(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): string {
  const cell = getCell(sheet, rowIndex, colIndex);
  if (!cell || cell.v === undefined || cell.v === null) return '';
  return String(cell.w ?? cell.v).trim();
}

function extractBirthDate(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): string {
  const cell = getCell(sheet, rowIndex, colIndex);
  if (!cell || cell.v === undefined || cell.v === null) return '';

  if (cell.t === 'd' && cell.v instanceof Date) {
    const d = cell.v;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  if (cell.t === 'n' && typeof cell.v === 'number') {
    // Check if formatted string already looks like DD/MM/YYYY
    if (typeof cell.w === 'string' && /\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(cell.w.trim())) {
      return cell.w.trim();
    }
    // Convert Excel serial date number
    const parsed = XLSX.SSF.parse_date_code(cell.v);
    if (parsed && parsed.y > 1900) {
      const dd = String(parsed.d).padStart(2, '0');
      const mm = String(parsed.m).padStart(2, '0');
      return `${dd}/${mm}/${parsed.y}`;
    }
  }

  return String(cell.w ?? cell.v).trim();
}

function extractScore(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): number | null {
  const cell = getCell(sheet, rowIndex, colIndex);
  if (!cell || cell.v === undefined || cell.v === null) return null;

  if (typeof cell.v === 'number') {
    if (!Number.isFinite(cell.v)) return null;
    return Math.round(cell.v * 100) / 100;
  }

  const rawText = String(cell.v).trim();
  if (!rawText || rawText === '-' || rawText === '--') return null;

  const normalized = rawText.replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

function extractStt(sheet: XLSX.WorkSheet, rowIndex: number, colIndex: number): number | null {
  const cell = getCell(sheet, rowIndex, colIndex);
  if (!cell || cell.v === undefined || cell.v === null) return null;

  if (typeof cell.v === 'number') {
    return Number.isInteger(cell.v) && cell.v > 0 ? cell.v : null;
  }

  const rawText = String(cell.v).trim();
  if (!/^\d+$/.test(rawText)) return null;
  const num = Number(rawText);
  return num > 0 ? num : null;
}

/**
 * Parse a multi-sheet school gradebook Excel file (.xls or .xlsx).
 * - Iterates over all sheets (workbook.SheetNames)
 * - Row 3 (index 2, Col A): Subject, Semester, Academic Year
 * - Row 4 (index 3, Col A): Grade level & Class name
 * - Rows 6-7 (index 5-6): 2-row table headers (skipped)
 * - Row 8+ (index 7+): Student records (Col C + Col D merged into Full Name)
 */
export async function parseGradebookExcel(file: File): Promise<ParsedWorkbookResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    cellText: true,
    cellNF: true,
  });

  const sheets: ParsedSheetResult[] = [];
  const skippedSheets: { sheetName: string; reason: string }[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) {
      skippedSheets.push({ sheetName, reason: 'Sheet trống, không có dữ liệu.' });
      continue;
    }

    const range = XLSX.utils.decode_range(sheet['!ref']);
    const titleMeta = parseTitleMetadata(sheet, sheetName);
    const classMeta = parseClassMetadata(sheet, sheetName);
    const warnings: string[] = [];

    if (!titleMeta.rawTitleLine) {
      warnings.push('Không tìm thấy dòng tiêu đề ở dòng 3 (A3); đã tự nhận diện mặc định.');
    }
    if (!classMeta.rawClassLine) {
      warnings.push('Không tìm thấy thông tin lớp ở dòng 4 (A4); đã lấy theo tên sheet.');
    }

    const students: ParsedStudentRow[] = [];

    // Start from Row 8 (index 7), skipping 2-row headers at index 5 & 6
    for (let r = 7; r <= range.e.r; r++) {
      const stt = extractStt(sheet, r, 0);
      if (stt === null) {
        // Skip non-numeric STT rows (blanks, notes, teacher signature lines)
        continue;
      }

      const studentCode = extractStudentCode(sheet, r, 1);
      const colC = extractTextCell(sheet, r, 2);
      const colD = extractTextCell(sheet, r, 3);
      const fullName = `${String(colC || '').trim()} ${String(colD || '').trim()}`
        .replace(/\s+/g, ' ')
        .trim();

      if (!studentCode && !fullName) {
        continue;
      }

      if (!studentCode) {
        warnings.push(`Dòng ${r + 1} (${fullName}): Thiếu mã học sinh, đã bỏ qua.`);
        continue;
      }

      const birthDate = extractBirthDate(sheet, r, 4);
      const tx1 = extractScore(sheet, r, 5);
      const tx2 = extractScore(sheet, r, 6);
      const tx3 = extractScore(sheet, r, 7);
      const tx4 = extractScore(sheet, r, 8);
      const tx5 = extractScore(sheet, r, 9);
      const gk1 = extractScore(sheet, r, 10);
      const ck1 = extractScore(sheet, r, 11);
      const dtbMhk = extractScore(sheet, r, 12);
      const teacherComment = extractTextCell(sheet, r, 13);

      students.push({
        stt,
        studentCode,
        lastName: colC,
        firstName: colD,
        fullName: fullName || studentCode,
        birthDate,
        tx1,
        tx2,
        tx3,
        tx4,
        tx5,
        gk1,
        ck1,
        dtbMhk,
        teacherComment,
      });
    }

    if (students.length === 0) {
      skippedSheets.push({
        sheetName,
        reason: 'Không tìm thấy dòng học sinh hợp lệ từ dòng 8 trở đi.',
      });
      continue;
    }

    sheets.push({
      sheetName,
      className: classMeta.className,
      subjectName: titleMeta.subjectName,
      semester: titleMeta.semester,
      academicYear: titleMeta.academicYear,
      rawTitleLine: titleMeta.rawTitleLine,
      rawClassLine: classMeta.rawClassLine,
      students,
      warnings,
    });
  }

  return {
    fileName: file.name,
    sheets,
    skippedSheets,
  };
}

function splitVietnameseFullName(fullName: string): [string, string] {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return ['', fullName.trim()];
  const firstName = parts.pop() || '';
  return [parts.join(' '), firstName];
}

/**
 * Export a class gradebook table back into the standard school Excel (.xlsx) format.
 */
export function exportGradebookToExcel(params: {
  academicYear: string;
  semester: string;
  subjectName: string;
  className: string;
  rows: GradeRowItem[];
  includeDtbMhk: boolean;
}) {
  const { academicYear, semester, subjectName, className, rows, includeDtbMhk } = params;
  const gradeLevelMatch = className.match(/^(\d{1,2})/);
  const gradeLevel = gradeLevelMatch ? gradeLevelMatch[1] : '';

  const aoa: (string | number | null)[][] = [
    ['SỞ GIÁO DỤC VÀ ĐÀO TẠO'],
    ['TRƯỜNG THPT'],
    [
      `BẢNG ĐIỂM CHI TIẾT - MÔN ${subjectName.toUpperCase()} - ${semester.toUpperCase()} - NĂM HỌC ${academicYear}`,
    ],
    [gradeLevel ? `Khối ${gradeLevel} - Lớp ${className}` : `Lớp ${className}`],
    [],
    [
      'STT',
      'Mã học sinh',
      'Họ và tên',
      '',
      'Ngày sinh',
      'ĐĐGtx',
      '',
      '',
      '',
      '',
      'ĐĐGgk',
      'ĐĐGck',
      'ĐTB mhk',
      'Nhận xét',
    ],
    [
      '',
      '',
      'Họ đệm',
      'Tên',
      '',
      'TX1',
      'TX2',
      'TX3',
      'TX4',
      'TX5',
      'GK1',
      'CK1',
      '',
      '',
    ],
  ];

  rows.forEach((row, index) => {
    const [lastName, firstName] = splitVietnameseFullName(row.fullName);
    aoa.push([
      index + 1,
      row.studentCode,
      lastName,
      firstName,
      row.birthDate,
      row.tx1,
      row.tx2,
      row.tx3,
      row.tx4,
      row.tx5,
      row.gk1,
      row.ck1,
      includeDtbMhk ? row.dtbMhk : null,
      row.teacherComment || '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [
    { s: { r: 2, c: 0 }, e: { r: 2, c: 13 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 13 } },
    { s: { r: 5, c: 0 }, e: { r: 6, c: 0 } },
    { s: { r: 5, c: 1 }, e: { r: 6, c: 1 } },
    { s: { r: 5, c: 2 }, e: { r: 5, c: 3 } },
    { s: { r: 5, c: 4 }, e: { r: 6, c: 4 } },
    { s: { r: 5, c: 5 }, e: { r: 5, c: 9 } },
    { s: { r: 5, c: 12 }, e: { r: 6, c: 12 } },
    { s: { r: 5, c: 13 }, e: { r: 6, c: 13 } },
  ];

  ws['!cols'] = [
    { wch: 6 },
    { wch: 15 },
    { wch: 22 },
    { wch: 12 },
    { wch: 13 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 7 },
    { wch: 8 },
    { wch: 8 },
    { wch: 10 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  const safeSheetName = `${subjectName}_${className}`
    .replace(/[\\/?*[\]:]/g, '_')
    .slice(0, 31);
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const safeFileName = `SoDiem_${subjectName}_${className}_${semester}_${academicYear}`
    .replace(/[\s/\\:*?"<>|]+/g, '_')
    .concat('.xlsx');

  XLSX.writeFile(wb, safeFileName);
}

/**
 * Generate & download a realistic multi-sheet sample school gradebook (.xlsx)
 * matching the exact 2-row header and split Họ đệm / Tên specification.
 */
export function downloadSampleGradebookExcel() {
  const wb = XLSX.utils.book_new();

  const buildSheet = (
    className: string,
    students: [string, string, string, string, number | null, number | null, number | null, number | null, number | null, number | null, number | null, number | null, string][]
  ) => {
    const aoa: (string | number | null)[][] = [
      ['SỞ GIÁO DỤC VÀ ĐÀO TẠO'],
      ['TRƯỜNG THPT MẪU'],
      ['BẢNG ĐIỂM CHI TIẾT - MÔN TIN HỌC - HỌC KỲ 1 - NĂM HỌC 2024-2025'],
      [`Khối 12 - Lớp ${className}`],
      [],
      ['STT', 'Mã học sinh', 'Họ và tên', '', 'Ngày sinh', 'ĐĐGtx', '', '', '', '', 'ĐĐGgk', 'ĐĐGck', 'ĐTB mhk', 'Nhận xét'],
      ['', '', 'Họ đệm', 'Tên', '', 'TX1', 'TX2', 'TX3', 'TX4', 'TX5', 'GK1', 'CK1', '', ''],
      ...students.map((s, idx) => [idx + 1, ...s]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 2, c: 0 }, e: { r: 2, c: 13 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 13 } },
      { s: { r: 5, c: 2 }, e: { r: 5, c: 3 } },
      { s: { r: 5, c: 5 }, e: { r: 5, c: 9 } },
    ];
    ws['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 22 },
      { wch: 12 },
      { wch: 13 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 7 },
      { wch: 8 },
      { wch: 8 },
      { wch: 10 },
      { wch: 32 },
    ];
    return ws;
  };

  const sheet1210 = buildSheet('12/10', [
    ['2304858997', 'Nguyễn Minh', 'Anh', '09/10/2008', 9.0, 8.5, 9.5, null, null, 9.0, 9.25, 9.1, 'Tư duy thuật toán tốt, chăm chỉ thực hành'],
    ['2304858998', 'Trần Hoàng', 'Bảo', '14/03/2008', 8.0, 7.5, 8.5, null, null, 8.0, 8.5, 8.2, 'Nắm chắc kiến thức cơ bản'],
    ['2304858999', 'Lê Thị Thu', 'Hà', '22/07/2008', 9.5, 9.0, 10.0, null, null, 9.5, 9.5, 9.5, 'Xuất sắc, tích cực hỗ trợ nhóm'],
    ['2304859000', 'Phạm Đức', 'Khang', '05/11/2008', 7.0, 6.5, 7.5, null, null, 7.25, 7.5, 7.2, 'Cần luyện thêm bài tập truy vấn SQL'],
    ['2304859001', 'Võ Ngọc Khánh', 'Linh', '19/01/2008', 8.5, 9.0, 8.5, null, null, 8.75, 9.0, 8.8, 'Bài thực hành trình bày rõ ràng'],
  ]);

  const sheet1211 = buildSheet('12/11', [
    ['2304859101', 'Đặng Quốc', 'Huy', '12/04/2008', 8.5, 8.0, 9.0, 8.5, null, 8.5, 8.75, 8.6, 'Tiến bộ rõ rệt ở cuối kỳ'],
    ['2304859102', 'Huỳnh Gia', 'Hân', '28/08/2008', 9.0, 9.5, 9.0, 9.5, null, 9.25, 9.5, 9.3, 'Học tập nghiêm túc, đạt kết quả cao'],
    ['2304859103', 'Bùi Tiến', 'Đạt', '03/12/2008', 6.5, 7.0, 6.5, 7.5, null, 7.0, 7.25, 7.0, 'Cần chú ý nghe giảng hơn trên lớp'],
    ['2304859104', 'Phan Thảo', 'Nhi', '16/06/2008', 8.0, 8.5, 8.0, 8.5, null, 8.25, 8.5, 8.3, 'Hoàn thành tốt các bài kiểm tra'],
  ]);

  XLSX.utils.book_append_sheet(wb, sheet1210, 'tin_hoc_12_10');
  XLSX.utils.book_append_sheet(wb, sheet1211, 'tin_hoc_12_11');
  XLSX.writeFile(wb, 'SoDiem_Mau_TinHoc_HK1_2024-2025.xlsx');
}
