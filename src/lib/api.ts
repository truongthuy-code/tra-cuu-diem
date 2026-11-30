import type {
  PublicLookupOption,
  StudentLookupResult,
} from '../types/gradebook';

/**
 * Safely parse a fetch Response as JSON.
 * Prevents raw SyntaxError ("Unexpected token ...") when a server/proxy returns
 * HTML or plain-text error pages (e.g. 404 "The page could not be found", 502/503).
 */
export async function parseJsonResponse<T>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  let isValidJson = false;

  if (trimmed.length > 0 && (contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('['))) {
    try {
      parsed = JSON.parse(trimmed);
      isValidJson = true;
    } catch {
      isValidJson = false;
    }
  }

  if (!res.ok) {
    if (isValidJson && parsed && typeof parsed === 'object') {
      const errObj = parsed as { error?: unknown; message?: unknown };
      const serverMsg =
        (typeof errObj.error === 'string' && errObj.error.trim()) ||
        (typeof errObj.message === 'string' && errObj.message.trim());
      if (serverMsg) {
        throw new Error(serverMsg);
      }
    }

    if (res.status === 404) {
      throw new Error(
        'Không tìm thấy đường dẫn API tra cứu điểm (HTTP 404). Vui lòng kiểm tra máy chủ backend đang hoạt động hoặc cấu hình biến môi trường Supabase.'
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        'Phiên làm việc không hợp lệ hoặc bạn không có quyền truy cập (HTTP ' +
          res.status +
          ').'
      );
    }
    if (res.status >= 500) {
      throw new Error(
        `Máy chủ dữ liệu đang tạm thời gián đoạn (HTTP ${res.status}). Vui lòng thử lại sau vài giây.`
      );
    }
    throw new Error(`${fallbackError} (HTTP ${res.status})`);
  }

  if (!isValidJson) {
    throw new Error(
      'Máy chủ trả về dữ liệu không đúng định dạng JSON. Vui lòng kiểm tra lại đường dẫn API hoặc tải lại trang.'
    );
  }

  return parsed as T;
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const USE_SUPABASE_DIRECT = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

interface SupabaseLookupOptionRow {
  academic_year_id: string;
  academic_year_name: string;
  semester: string;
  subject_id: string;
  subject_name: string;
}

interface SupabaseStudentLookupRow {
  student_code: string;
  full_name: string;
  birth_date: string;
  class_name: string;
  subject_name: string;
  semester: string;
  academic_year_name: string;
  tx1: number | null;
  tx2: number | null;
  tx3: number | null;
  tx4: number | null;
  tx5: number | null;
  gk1: number | null;
  ck1: number | null;
  dtb_mhk: number | null;
  show_dtb_mhk: boolean;
  teacher_comment: string;
  updated_at: string;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export async function fetchPublicLookupOptions(): Promise<PublicLookupOption[]> {
  if (USE_SUPABASE_DIRECT) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_published_lookup_options`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({}),
      }
    );
    const rows = await parseJsonResponse<SupabaseLookupOptionRow[]>(
      res,
      'Không thể tải danh sách năm học và môn học đang công bố.'
    );
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      academicYearId: row.academic_year_id,
      academicYearName: row.academic_year_name,
      semester: row.semester,
      subjectId: row.subject_id,
      subjectName: row.subject_name,
    }));
  }

  const res = await fetch('/api/public/options', {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ options?: PublicLookupOption[] }>(
    res,
    'Không thể tải danh sách năm học, học kỳ và môn học đang công bố.'
  );
  return Array.isArray(data.options) ? data.options : [];
}

export async function lookupPublicStudentGrade(params: {
  studentCode: string;
  subjectId: string;
  semester: string;
  academicYearId?: string;
}): Promise<StudentLookupResult> {
  if (USE_SUPABASE_DIRECT) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/lookup_student_grade`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          p_student_code: params.studentCode.trim(),
          p_subject_id: params.subjectId,
          p_semester: params.semester.trim(),
        }),
      }
    );
    const rows = await parseJsonResponse<SupabaseStudentLookupRow[]>(
      res,
      'Không thể tra cứu điểm vào lúc này.'
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(
        'Không tìm thấy kết quả điểm phù hợp. Vui lòng kiểm tra lại Mã học sinh hoặc bảng điểm chưa được giáo viên công bố.'
      );
    }
    const r = rows[0];
    return {
      studentCode: r.student_code,
      fullName: r.full_name,
      birthDate: r.birth_date || '',
      className: r.class_name,
      subjectName: r.subject_name,
      semester: r.semester,
      academicYearName: r.academic_year_name,
      tx1: toNullableNumber(r.tx1),
      tx2: toNullableNumber(r.tx2),
      tx3: toNullableNumber(r.tx3),
      tx4: toNullableNumber(r.tx4),
      tx5: toNullableNumber(r.tx5),
      gk1: toNullableNumber(r.gk1),
      ck1: toNullableNumber(r.ck1),
      dtbMhk: r.show_dtb_mhk ? toNullableNumber(r.dtb_mhk) : null,
      showDtbMhk: Boolean(r.show_dtb_mhk),
      teacherComment: r.teacher_comment || '',
      updatedAt: r.updated_at,
    };
  }

  const res = await fetch('/api/public/lookup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      studentCode: params.studentCode.trim(),
      subjectId: params.subjectId,
      semester: params.semester.trim(),
      academicYearId: params.academicYearId || undefined,
    }),
  });
  const data = await parseJsonResponse<{ result?: StudentLookupResult }>(
    res,
    'Không tìm thấy kết quả điểm phù hợp.'
  );
  if (!data.result) {
    throw new Error(
      'Không tìm thấy kết quả điểm phù hợp. Vui lòng kiểm tra lại Mã học sinh hoặc bảng điểm chưa được giáo viên công bố.'
    );
  }
  return data.result;
}
