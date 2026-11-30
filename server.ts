import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  deleteClassGrades,
  getPublicLookupOptions,
  getTeacherGrades,
  getTeacherMeta,
  importTeacherSheets,
  lookupStudentGrade,
  updateGradeVisibility,
  updateTeacherGrade,
} from './src/db/repository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeScoreInput(val: unknown): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
  if (!Number.isFinite(num) || num < 0 || num > 10) {
    throw new Error('Điểm số phải nằm trong khoảng từ 0 đến 10.');
  }
  return Math.round(num * 100) / 100;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '15mb' }));

  // =========================================================================
  // PUBLIC STUDENT ENDPOINTS (Zero student lists exposed)
  // =========================================================================

  app.get('/api/public/options', async (_req, res) => {
    try {
      const options = await getPublicLookupOptions();
      res.json({ options });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể tải danh sách tra cứu.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/public/lookup', async (req, res) => {
    try {
      const { studentCode, subjectId, semester, academicYearId } = req.body || {};

      if (typeof studentCode !== 'string' || !studentCode.trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập Mã học sinh.' });
      }
      if (typeof subjectId !== 'string' || !UUID_REGEX.test(subjectId)) {
        return res.status(400).json({ error: 'Vui lòng chọn Môn học hợp lệ.' });
      }
      if (typeof semester !== 'string' || !semester.trim()) {
        return res.status(400).json({ error: 'Vui lòng chọn Học kỳ.' });
      }
      if (
        academicYearId !== undefined &&
        academicYearId !== '' &&
        (typeof academicYearId !== 'string' || !UUID_REGEX.test(academicYearId))
      ) {
        return res.status(400).json({ error: 'Năm học không hợp lệ.' });
      }

      const result = await lookupStudentGrade({
        studentCode: studentCode.trim(),
        subjectId,
        semester: semester.trim(),
        academicYearId: academicYearId || undefined,
      });

      if (!result) {
        return res.status(404).json({
          error:
            'Không tìm thấy kết quả điểm phù hợp. Vui lòng kiểm tra lại Mã học sinh hoặc bảng điểm chưa được giáo viên công bố.',
        });
      }

      return res.json({ result });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Lỗi khi tra cứu điểm.';
      return res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // AUTHENTICATED TEACHER ENDPOINTS
  // =========================================================================

  app.get('/api/teacher/meta', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meta = await getTeacherMeta(req.user!.uid);
      res.json(meta);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể tải dữ liệu giáo viên.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/teacher/grades', requireAuth, async (req: AuthRequest, res) => {
    try {
      const classId = String(req.query.classId || '');
      const subjectId = String(req.query.subjectId || '');
      const semester = String(req.query.semester || '');

      if (!UUID_REGEX.test(classId) || !UUID_REGEX.test(subjectId) || !semester.trim()) {
        return res.status(400).json({ error: 'Thiếu thông tin lớp, môn học hoặc học kỳ.' });
      }

      const data = await getTeacherGrades({
        teacherId: req.user!.uid,
        classId,
        subjectId,
        semester: semester.trim(),
      });

      return res.json(data);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể tải bảng điểm.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/teacher/import', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sheets, publishImmediately, showDtbMhk } = req.body || {};

      if (!Array.isArray(sheets) || sheets.length === 0 || sheets.length > 50) {
        return res.status(400).json({ error: 'Danh sách sheet nhập vào không hợp lệ.' });
      }

      const sanitizedSheets = sheets.map((sheet: Record<string, unknown>) => {
        const rawStudents = Array.isArray(sheet.students) ? sheet.students : [];
        return {
          sheetName: String(sheet.sheetName || '').trim().slice(0, 100),
          className: String(sheet.className || '').trim().slice(0, 50),
          subjectName: String(sheet.subjectName || '').trim().slice(0, 100),
          semester: String(sheet.semester || '').trim().slice(0, 50),
          academicYear: String(sheet.academicYear || '').trim().slice(0, 30),
          rawTitleLine: String(sheet.rawTitleLine || '').slice(0, 300),
          rawClassLine: String(sheet.rawClassLine || '').slice(0, 150),
          warnings: [],
          students: rawStudents.slice(0, 500).map((s: Record<string, unknown>, idx: number) => ({
            stt: Number(s.stt) || idx + 1,
            studentCode: String(s.studentCode || '').trim().slice(0, 40),
            lastName: String(s.lastName || '').trim().slice(0, 80),
            firstName: String(s.firstName || '').trim().slice(0, 40),
            fullName: String(s.fullName || '').trim().slice(0, 120),
            birthDate: String(s.birthDate || '').trim().slice(0, 30),
            tx1: sanitizeScoreInput(s.tx1) ?? null,
            tx2: sanitizeScoreInput(s.tx2) ?? null,
            tx3: sanitizeScoreInput(s.tx3) ?? null,
            tx4: sanitizeScoreInput(s.tx4) ?? null,
            tx5: sanitizeScoreInput(s.tx5) ?? null,
            gk1: sanitizeScoreInput(s.gk1) ?? null,
            ck1: sanitizeScoreInput(s.ck1) ?? null,
            dtbMhk: sanitizeScoreInput(s.dtbMhk) ?? null,
            teacherComment: String(s.teacherComment || '').trim().slice(0, 500),
          })),
        };
      });

      const result = await importTeacherSheets({
        teacherId: req.user!.uid,
        sheets: sanitizedSheets,
        publishImmediately: Boolean(publishImmediately),
        showDtbMhk: showDtbMhk !== false,
      });

      return res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Lỗi khi nhập dữ liệu sổ điểm.';
      return res.status(400).json({ error: message });
    }
  });

  app.patch('/api/teacher/grades/:gradeId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { gradeId } = req.params;
      if (!UUID_REGEX.test(gradeId)) {
        return res.status(400).json({ error: 'Mã bản ghi điểm không hợp lệ.' });
      }

      const body = req.body || {};
      const patch: Record<string, number | string | null> = {};

      const scoreKeys = ['tx1', 'tx2', 'tx3', 'tx4', 'tx5', 'gk1', 'ck1', 'dtbMhk'] as const;
      for (const key of scoreKeys) {
        if (key in body) {
          const parsed = sanitizeScoreInput(body[key]);
          if (parsed !== undefined) {
            patch[key] = parsed;
          }
        }
      }

      if ('teacherComment' in body) {
        patch.teacherComment = String(body.teacherComment ?? '').trim().slice(0, 500);
      }

      const updated = await updateTeacherGrade({
        teacherId: req.user!.uid,
        gradeId,
        patch,
      });

      if (!updated) {
        return res.status(404).json({ error: 'Không tìm thấy bản ghi điểm hoặc bạn không có quyền sửa.' });
      }

      return res.json({ grade: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể cập nhật điểm số.';
      return res.status(400).json({ error: message });
    }
  });

  app.patch('/api/teacher/visibility', requireAuth, async (req: AuthRequest, res) => {
    try {
      const {
        scope,
        classId,
        subjectId,
        semester,
        academicYearId,
        isPublished,
        showDtbMhk,
      } = req.body || {};

      if (scope !== 'class' && scope !== 'subject') {
        return res.status(400).json({ error: 'Phạm vi cập nhật không hợp lệ.' });
      }
      if (!UUID_REGEX.test(String(subjectId || ''))) {
        return res.status(400).json({ error: 'Môn học không hợp lệ.' });
      }
      if (scope === 'class' && !UUID_REGEX.test(String(classId || ''))) {
        return res.status(400).json({ error: 'Lớp học không hợp lệ.' });
      }
      if (typeof semester !== 'string' || !semester.trim()) {
        return res.status(400).json({ error: 'Học kỳ không hợp lệ.' });
      }

      const result = await updateGradeVisibility({
        teacherId: req.user!.uid,
        scope,
        classId: classId || undefined,
        subjectId,
        semester: semester.trim(),
        academicYearId: academicYearId || undefined,
        isPublished: typeof isPublished === 'boolean' ? isPublished : undefined,
        showDtbMhk: typeof showDtbMhk === 'boolean' ? showDtbMhk : undefined,
      });

      return res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể cập nhật trạng thái công bố.';
      return res.status(500).json({ error: message });
    }
  });

  app.delete('/api/teacher/class-grades', requireAuth, async (req: AuthRequest, res) => {
    try {
      const classId = String(req.query.classId || '');
      const subjectId = String(req.query.subjectId || '');
      const semester = String(req.query.semester || '');

      if (!UUID_REGEX.test(classId) || !UUID_REGEX.test(subjectId) || !semester.trim()) {
        return res.status(400).json({ error: 'Thiếu thông tin để xóa bảng điểm.' });
      }

      const result = await deleteClassGrades({
        teacherId: req.user!.uid,
        classId,
        subjectId,
        semester: semester.trim(),
      });

      return res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Không thể xóa bảng điểm lớp học.';
      return res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // API 404 & JSON ERROR HANDLERS (Never fall through to HTML for /api/*)
  // =========================================================================

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy đường dẫn API yêu cầu.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        console.error('Unhandled API error:', err);
        const status =
          typeof (err as { status?: unknown })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const message =
          status === 400
            ? 'Dữ liệu gửi lên không đúng định dạng JSON.'
            : 'Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại.';
        return res.status(status).json({ error: message });
      }
      return next(err);
    }
  );

  // =========================================================================
  // VITE / STATIC SERVING
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Grade lookup portal server running on http://localhost:${PORT}`);
  });
}

startServer();
