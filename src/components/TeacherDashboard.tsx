import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  LogOut,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type {
  GradeRowItem,
  ParsedSheetResult,
  ParsedWorkbookResult,
  TeacherGradesResponse,
  TeacherMetaResponse,
} from '../types/gradebook';
import {
  downloadSampleGradebookExcel,
  exportGradebookToExcel,
  parseGradebookExcel,
} from '../utils/excelParser';
import { parseJsonResponse } from '../lib/api';
import { ImportPreviewModal } from './ImportPreviewModal';

interface TeacherDashboardProps {
  onGoToStudentPortal: () => void;
}

type EditableRowDraft = {
  tx1: string;
  tx2: string;
  tx3: string;
  tx4: string;
  tx5: string;
  gk1: string;
  ck1: string;
  dtbMhk: string;
  teacherComment: string;
};

function scoreToInput(v: number | null): string {
  return v === null || v === undefined ? '' : String(v);
}

function formatScore(v: number | null): string {
  if (v === null || v === undefined) return '—';
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

export function TeacherDashboard({ onGoToStudentPortal }: TeacherDashboardProps) {
  const { user, logout, authFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [meta, setMeta] = useState<TeacherMetaResponse | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const [gradesData, setGradesData] = useState<TeacherGradesResponse | null>(null);
  const [loadingGrades, setLoadingGrades] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [draggingFile, setDraggingFile] = useState(false);
  const [parsedWorkbook, setParsedWorkbook] = useState<ParsedWorkbookResult | null>(null);
  const [importing, setImporting] = useState(false);

  const [editingGradeId, setEditingGradeId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditableRowDraft | null>(null);
  const [savingRow, setSavingRow] = useState(false);

  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [deletingClass, setDeletingClass] = useState(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const showNotice = useCallback((type: 'success' | 'error', message: string) => {
    setBanner({ type, message });
  }, []);

  const fetchMeta = useCallback(
    async (preferredSelection?: {
      academicYearId?: string;
      classId?: string;
      subjectId?: string;
      semester?: string;
    }) => {
      setLoadingMeta(true);
      try {
        const res = await authFetch('/api/teacher/meta');
        const data = await parseJsonResponse<TeacherMetaResponse>(
          res,
          'Không thể tải danh mục lớp học.'
        );
        setMeta(data);

        const nextYearId =
          preferredSelection?.academicYearId &&
          data.academicYears.some((y) => y.id === preferredSelection.academicYearId)
            ? preferredSelection.academicYearId
            : selectedYearId && data.academicYears.some((y) => y.id === selectedYearId)
              ? selectedYearId
              : data.academicYears[0]?.id || '';

        const classesInYear = data.classes.filter((c) => c.academicYearId === nextYearId);
        const nextClassId =
          preferredSelection?.classId &&
          classesInYear.some((c) => c.id === preferredSelection.classId)
            ? preferredSelection.classId
            : selectedClassId && classesInYear.some((c) => c.id === selectedClassId)
              ? selectedClassId
              : classesInYear[0]?.id || '';

        const nextSubjectId =
          preferredSelection?.subjectId &&
          data.subjects.some((s) => s.id === preferredSelection.subjectId)
            ? preferredSelection.subjectId
            : selectedSubjectId && data.subjects.some((s) => s.id === selectedSubjectId)
              ? selectedSubjectId
              : data.subjects[0]?.id || '';

        const nextSemester =
          preferredSelection?.semester && data.semesters.includes(preferredSelection.semester)
            ? preferredSelection.semester
            : selectedSemester && data.semesters.includes(selectedSemester)
              ? selectedSemester
              : data.semesters[0] || 'Học kỳ 1';

        setSelectedYearId(nextYearId);
        setSelectedClassId(nextClassId);
        setSelectedSubjectId(nextSubjectId);
        setSelectedSemester(nextSemester);
      } catch (err: unknown) {
        showNotice(
          'error',
          err instanceof Error ? err.message : 'Không thể tải dữ liệu giáo viên.'
        );
      } finally {
        setLoadingMeta(false);
      }
    },
    [authFetch, selectedClassId, selectedSemester, selectedSubjectId, selectedYearId, showNotice]
  );

  useEffect(() => {
    fetchMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchGrades = useCallback(async () => {
    if (!selectedClassId || !selectedSubjectId || !selectedSemester) {
      setGradesData(null);
      return;
    }
    setLoadingGrades(true);
    setConfirmDeleteClass(false);
    try {
      const qs = new URLSearchParams({
        classId: selectedClassId,
        subjectId: selectedSubjectId,
        semester: selectedSemester,
      });
      const res = await authFetch(`/api/teacher/grades?${qs.toString()}`);
      const data = await parseJsonResponse<TeacherGradesResponse>(
        res,
        'Không thể tải bảng điểm lớp học.'
      );
      setGradesData(data);
    } catch (err: unknown) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Lỗi khi tải bảng điểm.'
      );
    } finally {
      setLoadingGrades(false);
    }
  }, [authFetch, selectedClassId, selectedSemester, selectedSubjectId, showNotice]);

  useEffect(() => {
    fetchGrades();
  }, [fetchGrades]);

  const classesForSelectedYear = useMemo(() => {
    if (!meta) return [];
    return meta.classes.filter((c) => c.academicYearId === selectedYearId);
  }, [meta, selectedYearId]);

  const filteredRows = useMemo(() => {
    const rows = gradesData?.rows || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q)
    );
  }, [gradesData, searchQuery]);

  const handleFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      showNotice('error', 'Vui lòng chọn file Excel định dạng .xls hoặc .xlsx.');
      return;
    }
    try {
      const result = await parseGradebookExcel(file);
      if (result.sheets.length === 0) {
        showNotice(
          'error',
          'Không tìm thấy dữ liệu học sinh hợp lệ (từ dòng 8 trở đi) trong các sheet của file Excel.'
        );
        return;
      }
      setParsedWorkbook(result);
    } catch {
      showNotice(
        'error',
        'Không thể đọc file Excel. Vui lòng kiểm tra file không bị hỏng hoặc đặt mật khẩu.'
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = async (payload: {
    sheets: ParsedSheetResult[];
    publishImmediately: boolean;
    showDtbMhk: boolean;
  }) => {
    setImporting(true);
    try {
      const res = await authFetch('/api/teacher/import', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await parseJsonResponse<{
        importedClasses: number;
        upsertedStudents: number;
        upsertedGrades: number;
        lastSelection?: {
          academicYearId: string;
          classId: string;
          subjectId: string;
          semester: string;
        } | null;
      }>(res, 'Lỗi khi nhập sổ điểm.');
      setParsedWorkbook(null);
      showNotice(
        'success',
        `Đã nhập thành công ${data.importedClasses} lớp (${data.upsertedGrades} bản ghi điểm đã được cập nhật).`
      );
      await fetchMeta(data.lastSelection || undefined);
      if (
        data.lastSelection &&
        data.lastSelection.classId === selectedClassId &&
        data.lastSelection.subjectId === selectedSubjectId &&
        data.lastSelection.semester === selectedSemester
      ) {
        await fetchGrades();
      }
    } catch (err: unknown) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Không thể lưu dữ liệu sổ điểm.'
      );
    } finally {
      setImporting(false);
    }
  };

  const startEditRow = (row: GradeRowItem) => {
    setEditingGradeId(row.gradeId);
    setEditDraft({
      tx1: scoreToInput(row.tx1),
      tx2: scoreToInput(row.tx2),
      tx3: scoreToInput(row.tx3),
      tx4: scoreToInput(row.tx4),
      tx5: scoreToInput(row.tx5),
      gk1: scoreToInput(row.gk1),
      ck1: scoreToInput(row.ck1),
      dtbMhk: scoreToInput(row.dtbMhk),
      teacherComment: row.teacherComment || '',
    });
  };

  const cancelEditRow = () => {
    setEditingGradeId(null);
    setEditDraft(null);
  };

  const saveEditRow = async (gradeId: string) => {
    if (!editDraft) return;
    setSavingRow(true);
    try {
      const res = await authFetch(`/api/teacher/grades/${gradeId}`, {
        method: 'PATCH',
        body: JSON.stringify(editDraft),
      });
      await parseJsonResponse(res, 'Không thể lưu điểm.');
      setEditingGradeId(null);
      setEditDraft(null);
      await fetchGrades();
      showNotice('success', 'Đã lưu thay đổi điểm số và nhận xét.');
    } catch (err: unknown) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Lỗi khi cập nhật điểm.'
      );
    } finally {
      setSavingRow(false);
    }
  };

  const handleToggleVisibility = async (params: {
    scope: 'class' | 'subject';
    isPublished?: boolean;
    showDtbMhk?: boolean;
  }) => {
    if (!selectedSubjectId || !selectedSemester) return;
    setTogglingVisibility(true);
    try {
      const res = await authFetch('/api/teacher/visibility', {
        method: 'PATCH',
        body: JSON.stringify({
          scope: params.scope,
          classId: params.scope === 'class' ? selectedClassId : undefined,
          subjectId: selectedSubjectId,
          semester: selectedSemester,
          academicYearId: selectedYearId || undefined,
          isPublished: params.isPublished,
          showDtbMhk: params.showDtbMhk,
        }),
      });
      const data = await parseJsonResponse<{ updatedCount: number }>(
        res,
        'Không thể cập nhật trạng thái hiển thị.'
      );
      await fetchGrades();

      if (typeof params.isPublished === 'boolean') {
        const scopeLabel = params.scope === 'class' ? 'lớp hiện tại' : 'toàn bộ các lớp của môn này';
        showNotice(
          'success',
          params.isPublished
            ? `Đã bật công bố điểm cho ${scopeLabel} (${data.updatedCount} học sinh).`
            : `Đã ẩn bảng điểm của ${scopeLabel} (${data.updatedCount} học sinh).`
        );
      } else if (typeof params.showDtbMhk === 'boolean') {
        showNotice(
          'success',
          params.showDtbMhk
            ? 'Đã bật hiển thị cột ĐTB mhk trên cổng học sinh.'
            : 'Đã ẩn cột ĐTB mhk trên cổng học sinh.'
        );
      }
    } catch (err: unknown) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Lỗi khi cập nhật trạng thái.'
      );
    } finally {
      setTogglingVisibility(false);
    }
  };

  const handleDeleteClassGrades = async () => {
    if (!selectedClassId || !selectedSubjectId || !selectedSemester) return;
    setDeletingClass(true);
    try {
      const qs = new URLSearchParams({
        classId: selectedClassId,
        subjectId: selectedSubjectId,
        semester: selectedSemester,
      });
      const res = await authFetch(`/api/teacher/class-grades?${qs.toString()}`, {
        method: 'DELETE',
      });
      const data = await parseJsonResponse<{ deletedCount: number }>(
        res,
        'Không thể xóa bảng điểm lớp.'
      );
      setConfirmDeleteClass(false);
      showNotice('success', `Đã xóa ${data.deletedCount} bản ghi điểm của lớp.`);
      await fetchGrades();
    } catch (err: unknown) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Lỗi khi xóa bảng điểm.'
      );
    } finally {
      setDeletingClass(false);
    }
  };

  const handleExportExcel = () => {
    if (!gradesData || !gradesData.classInfo || !gradesData.subjectInfo || gradesData.rows.length === 0) {
      return;
    }
    exportGradebookToExcel({
      academicYear: gradesData.classInfo.academicYearName,
      semester: gradesData.semester,
      subjectName: gradesData.subjectInfo.name,
      className: gradesData.classInfo.name,
      rows: gradesData.rows,
      includeDtbMhk: gradesData.summary.showDtbMhk,
    });
  };

  const summary = gradesData?.summary;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — clean nav links — single primary CTA */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BookOpen className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <span className="font-display text-base font-bold tracking-tight text-slate-900">
              Quản Lý Sổ Điểm
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={onGoToStudentPortal}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Cổng tra cứu học sinh
            </button>
            <button
              type="button"
              onClick={downloadSampleGradebookExcel}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Tải file sổ điểm mẫu
            </button>
            <span className="text-xs text-slate-400 truncate max-w-[220px]">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nhập sổ điểm Excel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xls,.xlsx"
        className="hidden"
        onChange={(e) => handleFileSelected(e.target.files?.[0])}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-6 space-y-6">
        {/* Mobile quick links */}
        <div className="flex md:hidden items-center justify-between gap-2 text-xs text-slate-600">
          <button
            type="button"
            onClick={onGoToStudentPortal}
            className="font-medium text-blue-700 underline underline-offset-2"
          >
            Cổng học sinh
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={downloadSampleGradebookExcel}
              className="font-medium text-slate-700"
            >
              File mẫu
            </button>
            <button
              type="button"
              onClick={logout}
              className="font-medium text-red-700"
            >
              Đăng xuất
            </button>
          </div>
        </div>

        {/* Notification Banner */}
        {banner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {banner.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="rounded p-1 hover:bg-black/5"
              aria-label="Đóng thông báo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Multi-Sheet Drag & Drop Upload Strip */}
        <section
          aria-label="Tải lên file sổ điểm Excel"
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingFile(true);
          }}
          onDragLeave={() => setDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingFile(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border border-dashed transition-colors ${
            draggingFile
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-white'
          } px-6 py-5`}
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-base font-bold text-slate-900">
                  Tải lên Sổ điểm nhà trường (Hỗ trợ nhiều sheet .xls / .xlsx)
                </h1>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Kéo thả file sổ điểm xuất từ hệ thống nhà trường vào đây. Hệ thống tự động đọc tất cả các sheet lớp, ghép cột Họ đệm + Tên và cập nhật đè (Upsert) theo Mã học sinh.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={downloadSampleGradebookExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Tải file mẫu (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Chọn file Excel</span>
              </button>
            </div>
          </div>
        </section>

        {/* Filter & Control Workspace */}
        {loadingMeta ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 animate-pulse space-y-4">
            <div className="grid grid-cols-4 gap-4">
              <div className="h-10 rounded-lg bg-slate-100" />
              <div className="h-10 rounded-lg bg-slate-100" />
              <div className="h-10 rounded-lg bg-slate-100" />
              <div className="h-10 rounded-lg bg-slate-100" />
            </div>
            <div className="h-48 rounded-lg bg-slate-100" />
          </div>
        ) : !meta || meta.classes.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
            <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
              Chưa có dữ liệu sổ điểm nào
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              Kéo thả file sổ điểm `.xls` hoặc `.xlsx` vào khung phía trên, hoặc tải file mẫu để trải nghiệm ngay quy trình đọc nhiều sheet và công bố điểm.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                <Upload className="h-4 w-4" />
                <span>Tải lên file sổ điểm đầu tiên</span>
              </button>
              <button
                type="button"
                onClick={downloadSampleGradebookExcel}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                <span>Tải file mẫu 2 lớp (.xlsx)</span>
              </button>
            </div>
          </div>
        ) : (
          <section className="rounded-xl border border-slate-200 bg-white">
            {/* Cascading Filters Bar */}
            <div className="border-b border-slate-200 px-6 py-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label
                    htmlFor="filter-year"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Năm học
                  </label>
                  <select
                    id="filter-year"
                    value={selectedYearId}
                    onChange={(e) => {
                      const nextYear = e.target.value;
                      setSelectedYearId(nextYear);
                      const firstClass = meta.classes.find(
                        (c) => c.academicYearId === nextYear
                      );
                      setSelectedClassId(firstClass?.id || '');
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {meta.academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-semester"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Học kỳ
                  </label>
                  <select
                    id="filter-semester"
                    value={selectedSemester}
                    onChange={(e) => setSelectedSemester(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {meta.semesters.map((sem) => (
                      <option key={sem} value={sem}>
                        {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-class"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Lớp học
                  </label>
                  <select
                    id="filter-class"
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {classesForSelectedYear.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        Lớp {cls.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="filter-subject"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Môn học
                  </label>
                  <select
                    id="filter-subject"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {meta.subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="search-student"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Tìm học sinh
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="search-student"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tên hoặc Mã HS..."
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Summary Metrics + Publishing & Display Toggles */}
            {summary && (
              <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-4">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                  {/* Quiet inline stats with typographic separators */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                    <div>
                      <span className="text-slate-500">Sĩ số: </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {summary.totalStudents}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">ĐTB lớp: </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {summary.averageDtb !== null ? summary.averageDtb.toFixed(2) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Trạng thái: </span>
                      <span
                        className={`font-semibold ${
                          summary.allPublished ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {summary.totalStudents === 0
                          ? 'Chưa có dữ liệu'
                          : summary.allPublished
                            ? `Đang công bố (${summary.publishedCount}/${summary.totalStudents})`
                            : summary.publishedCount > 0
                              ? `Công bố một phần (${summary.publishedCount}/${summary.totalStudents})`
                              : 'Đang ẩn với học sinh'}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Toggles & Actions */}
                  <div className="flex flex-wrap items-center gap-3">
                    {/* Toggle publish for current class */}
                    <button
                      type="button"
                      disabled={togglingVisibility || summary.totalStudents === 0}
                      onClick={() =>
                        handleToggleVisibility({
                          scope: 'class',
                          isPublished: !summary.allPublished,
                        })
                      }
                      className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                        summary.allPublished
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span>
                        {summary.allPublished ? 'Đang công bố lớp này' : 'Công bố điểm lớp này'}
                      </span>
                    </button>

                    {/* Publish / hide entire subject across all classes */}
                    <button
                      type="button"
                      disabled={togglingVisibility || summary.totalStudents === 0}
                      onClick={() =>
                        handleToggleVisibility({
                          scope: 'subject',
                          isPublished: !summary.allPublished,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <span>
                        {summary.allPublished ? 'Ẩn cả môn' : 'Công bố cả môn'}
                      </span>
                    </button>

                    {/* Toggle ĐTB mhk visibility */}
                    <button
                      type="button"
                      disabled={togglingVisibility || summary.totalStudents === 0}
                      onClick={() =>
                        handleToggleVisibility({
                          scope: 'class',
                          showDtbMhk: !summary.showDtbMhk,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                        summary.showDtbMhk
                          ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {summary.showDtbMhk ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {summary.showDtbMhk ? 'Hiện cột ĐTB mhk' : 'Ẩn cột ĐTB mhk'}
                      </span>
                    </button>

                    {/* Export Excel */}
                    <button
                      type="button"
                      disabled={summary.totalStudents === 0}
                      onClick={handleExportExcel}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Xuất Excel</span>
                    </button>

                    {/* Inline delete confirmation */}
                    {summary.totalStudents > 0 &&
                      (!confirmDeleteClass ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClass(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa bảng điểm</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs">
                          <span className="font-medium text-red-800">Xác nhận xóa?</span>
                          <button
                            type="button"
                            disabled={deletingClass}
                            onClick={handleDeleteClassGrades}
                            className="rounded bg-red-700 px-2 py-1 font-semibold text-white hover:bg-red-800"
                          >
                            {deletingClass ? '...' : 'Xóa'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteClass(false)}
                            className="rounded px-2 py-1 text-slate-700 hover:bg-white"
                          >
                            Hủy
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* High-Density Editable Gradebook Table */}
            <div className="overflow-x-auto">
              {loadingGrades ? (
                <div className="p-6 space-y-2.5 animate-pulse">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-10 rounded bg-slate-100" />
                  ))}
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  {searchQuery.trim()
                    ? `Không tìm thấy học sinh nào khớp với "${searchQuery}".`
                    : 'Chưa có bảng điểm cho lớp, môn học và học kỳ đang chọn.'}
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="w-12 px-3 py-3 text-center">STT</th>
                      <th className="px-3 py-3 whitespace-nowrap">Mã HS</th>
                      <th className="px-3 py-3 whitespace-nowrap">Họ và tên</th>
                      <th className="px-3 py-3 whitespace-nowrap">Ngày sinh</th>
                      <th className="w-16 px-2 py-3 text-right">TX1</th>
                      <th className="w-16 px-2 py-3 text-right">TX2</th>
                      <th className="w-16 px-2 py-3 text-right">TX3</th>
                      <th className="w-16 px-2 py-3 text-right">TX4</th>
                      <th className="w-16 px-2 py-3 text-right">TX5</th>
                      <th className="w-16 px-2 py-3 text-right">GK1</th>
                      <th className="w-16 px-2 py-3 text-right">CK1</th>
                      <th className="w-20 bg-blue-50/50 px-2.5 py-3 text-right text-blue-900 whitespace-nowrap">
                        ĐTB mhk
                      </th>
                      <th className="min-w-[200px] px-3 py-3">Nhận xét</th>
                      <th className="w-24 px-3 py-3 text-right">Sửa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.map((row, idx) => {
                      const isEditing = editingGradeId === row.gradeId && editDraft !== null;

                      return (
                        <tr
                          key={row.gradeId}
                          className={`transition-colors ${
                            isEditing ? 'bg-blue-50/40' : 'hover:bg-slate-50/90'
                          }`}
                        >
                          <td className="px-3 py-2.5 text-center font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                            {row.studentCode}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                            {row.fullName}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {row.birthDate || '—'}
                          </td>

                          {(['tx1', 'tx2', 'tx3', 'tx4', 'tx5', 'gk1', 'ck1', 'dtbMhk'] as const).map(
                            (field) => (
                              <td
                                key={field}
                                onClick={() => {
                                  if (!isEditing) startEditRow(row);
                                }}
                                className={`px-1.5 py-2 text-right font-mono text-xs tabular-nums ${
                                  field === 'dtbMhk'
                                    ? 'bg-blue-50/30 font-semibold text-blue-900'
                                    : field === 'gk1' || field === 'ck1'
                                      ? 'font-medium text-slate-900'
                                      : 'text-slate-700'
                                } ${!isEditing ? 'cursor-pointer' : ''}`}
                              >
                                {isEditing ? (
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={editDraft[field]}
                                    onChange={(e) =>
                                      setEditDraft((prev) =>
                                        prev ? { ...prev, [field]: e.target.value } : prev
                                      )
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') saveEditRow(row.gradeId);
                                      if (e.key === 'Escape') cancelEditRow();
                                    }}
                                    className="h-8 w-14 rounded border border-blue-400 bg-white px-1.5 text-right font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                                  />
                                ) : (
                                  formatScore(row[field])
                                )}
                              </td>
                            )
                          )}

                          <td
                            onClick={() => {
                              if (!isEditing) startEditRow(row);
                            }}
                            className={`px-3 py-2 text-xs text-slate-700 ${
                              !isEditing ? 'cursor-pointer' : ''
                            }`}
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDraft.teacherComment}
                                onChange={(e) =>
                                  setEditDraft((prev) =>
                                    prev
                                      ? { ...prev, teacherComment: e.target.value }
                                      : prev
                                  )
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveEditRow(row.gradeId);
                                  if (e.key === 'Escape') cancelEditRow();
                                }}
                                placeholder="Nhập nhận xét..."
                                className="h-8 w-full min-w-[180px] rounded border border-blue-400 bg-white px-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                              />
                            ) : (
                              <span className="line-clamp-1">
                                {row.teacherComment || (
                                  <span className="text-slate-300">—</span>
                                )}
                              </span>
                            )}
                          </td>

                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={savingRow}
                                  onClick={() => saveEditRow(row.gradeId)}
                                  className="inline-flex items-center justify-center rounded-md bg-blue-700 p-1.5 text-white hover:bg-blue-800 disabled:opacity-50"
                                  title="Lưu thay đổi"
                                  aria-label="Lưu thay đổi"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={savingRow}
                                  onClick={cancelEditRow}
                                  className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                                  title="Hủy"
                                  aria-label="Hủy sửa"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditRow(row)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Sửa</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Multi-sheet Import Preview Modal */}
      <ImportPreviewModal
        parsed={parsedWorkbook}
        importing={importing}
        onClose={() => setParsedWorkbook(null)}
        onConfirmImport={handleConfirmImport}
      />
    </div>
  );
}
