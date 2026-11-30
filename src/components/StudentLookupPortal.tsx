import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Lock,
  RotateCw,
  Search,
  UserCheck,
} from 'lucide-react';
import type { PublicLookupOption, StudentLookupResult } from '../types/gradebook';
import {
  fetchPublicLookupOptions,
  lookupPublicStudentGrade,
} from '../lib/gradebookService';
import { getFriendlyFirestoreError } from '../lib/firestoreError';

interface StudentLookupPortalProps {
  isTeacherSignedIn: boolean;
  onOpenTeacherLogin: () => void;
  onGoToTeacherDashboard: () => void;
}

function formatScore(value: number | null): string {
  if (value === null || value === undefined) return '—';
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

export function StudentLookupPortal({
  isTeacherSignedIn,
  onOpenTeacherLogin,
  onGoToTeacherDashboard,
}: StudentLookupPortalProps) {
  const [options, setOptions] = useState<PublicLookupOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [studentCode, setStudentCode] = useState('');

  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [result, setResult] = useState<StudentLookupResult | null>(null);

  const loadOptions = useCallback(async () => {
    setLoadingOptions(true);
    setOptionsError(null);
    try {
      const list = await fetchPublicLookupOptions();
      setOptions(list);
      if (list.length > 0) {
        // Default automatically to the latest published option
        setSelectedYearId(list[0].academicYearId);
        setSelectedSemester(list[0].semester);
        setSelectedSubjectId(list[0].subjectId);
      } else {
        setSelectedYearId('');
        setSelectedSemester('');
        setSelectedSubjectId('');
      }
    } catch (err: unknown) {
      setOptionsError(
        getFriendlyFirestoreError(
          err,
          'Không thể tải danh sách năm học, học kỳ và môn học đang công bố.'
        )
      );
    } finally {
      setLoadingOptions(false);
    }
  }, []);

  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const academicYears = useMemo(() => {
    const map = new Map<string, string>();
    options.forEach((opt) => {
      if (!map.has(opt.academicYearId)) {
        map.set(opt.academicYearId, opt.academicYearName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [options]);

  const semestersForYear = useMemo(() => {
    const set = new Set<string>();
    options
      .filter((opt) => opt.academicYearId === selectedYearId)
      .forEach((opt) => set.add(opt.semester));
    return Array.from(set);
  }, [options, selectedYearId]);

  const subjectsForYearSemester = useMemo(() => {
    const map = new Map<string, string>();
    options
      .filter(
        (opt) =>
          opt.academicYearId === selectedYearId &&
          opt.semester === selectedSemester
      )
      .forEach((opt) => {
        if (!map.has(opt.subjectId)) {
          map.set(opt.subjectId, opt.subjectName);
        }
      });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [options, selectedYearId, selectedSemester]);

  const handleYearChange = (newYearId: string) => {
    setSelectedYearId(newYearId);
    const matching = options.filter((o) => o.academicYearId === newYearId);
    if (matching.length > 0) {
      setSelectedSemester(matching[0].semester);
      setSelectedSubjectId(matching[0].subjectId);
    }
    setResult(null);
    setLookupError(null);
  };

  const handleSemesterChange = (newSemester: string) => {
    setSelectedSemester(newSemester);
    const matching = options.filter(
      (o) => o.academicYearId === selectedYearId && o.semester === newSemester
    );
    if (matching.length > 0) {
      setSelectedSubjectId(matching[0].subjectId);
    }
    setResult(null);
    setLookupError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = studentCode.trim();
    if (!trimmedCode) {
      setLookupError('Vui lòng nhập Mã học sinh để xem điểm.');
      setResult(null);
      return;
    }
    if (!selectedSubjectId || !selectedSemester) {
      setLookupError('Hiện chưa có bảng điểm nào được công bố cho bộ lọc đã chọn.');
      setResult(null);
      return;
    }

    setSearching(true);
    setLookupError(null);
    setResult(null);

    try {
      const record = await lookupPublicStudentGrade({
        studentCode: trimmedCode,
        subjectId: selectedSubjectId,
        semester: selectedSemester,
        academicYearId: selectedYearId,
      });
      setResult(record);
    } catch (err: unknown) {
      setLookupError(
        getFriendlyFirestoreError(
          err,
          'Không thể tra cứu điểm vào lúc này. Vui lòng thử lại.'
        )
      );
    } finally {
      setSearching(false);
    }
  };

  // Automatically hide empty TX columns
  const activeTxColumns = useMemo(() => {
    if (!result) return [];
    const allTx: { key: string; label: string; value: number | null }[] = [
      { key: 'tx1', label: 'TX1', value: result.tx1 },
      { key: 'tx2', label: 'TX2', value: result.tx2 },
      { key: 'tx3', label: 'TX3', value: result.tx3 },
      { key: 'tx4', label: 'TX4', value: result.tx4 },
      { key: 'tx5', label: 'TX5', value: result.tx5 },
    ];
    return allTx.filter((col) => col.value !== null && col.value !== undefined);
  }, [result]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Single-line wordmark, clean center spacer, single primary/subtle right action */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BookOpen className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <span className="font-display text-base font-bold tracking-tight text-slate-900">
              Cổng Tra Cứu Điểm
            </span>
          </div>

          <div className="flex items-center shrink-0">
            {isTeacherSignedIn ? (
              <button
                type="button"
                onClick={onGoToTeacherDashboard}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Trang quản lý giáo viên</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenTeacherLogin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <span>Giáo viên đăng nhập</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12 md:py-16">
        <div className="text-center">
          <h1 className="mx-auto max-w-2xl text-balance font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            CỔNG TRA CỨU ĐIỂM HỌC SINH
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Chọn năm học, học kỳ, môn học và nhập chính xác Mã học sinh để xem bảng điểm kiểm tra chi tiết.
          </p>
        </div>

        {/* Lookup Form Card */}
        <section
          aria-label="Biểu mẫu tra cứu điểm"
          className="mt-10 rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          {loadingOptions ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="h-11 rounded-lg bg-slate-100" />
                <div className="h-11 rounded-lg bg-slate-100" />
                <div className="h-11 rounded-lg bg-slate-100" />
              </div>
              <div className="h-12 rounded-lg bg-slate-100" />
            </div>
          ) : optionsError ? (
            <div className="flex flex-col gap-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{optionsError}</span>
              </div>
              <button
                type="button"
                onClick={loadOptions}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : options.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-base font-semibold text-slate-900">
                Hiện chưa có bảng điểm nào được công bố
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Giáo viên vui lòng đăng nhập để tải lên file sổ điểm Excel (.xls / .xlsx) và bật trạng thái công bố điểm cho học sinh tra cứu.
              </p>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={isTeacherSignedIn ? onGoToTeacherDashboard : onOpenTeacherLogin}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {isTeacherSignedIn ? 'Mở trang quản lý sổ điểm' : 'Giáo viên đăng nhập'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="lookup-year"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Năm học
                  </label>
                  <select
                    id="lookup-year"
                    value={selectedYearId}
                    onChange={(e) => handleYearChange(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lookup-semester"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Học kỳ
                  </label>
                  <select
                    id="lookup-semester"
                    value={selectedSemester}
                    onChange={(e) => handleSemesterChange(e.target.value)}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {semestersForYear.map((sem) => (
                      <option key={sem} value={sem}>
                        {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="lookup-subject"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Môn học
                  </label>
                  <select
                    id="lookup-subject"
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setResult(null);
                      setLookupError(null);
                    }}
                    className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {subjectsForYearSemester.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-1">
                <label
                  htmlFor="student-code-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Nhập Mã học sinh
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="student-code-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value)}
                      placeholder="VD: 2304858997"
                      className="h-12 w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 font-mono text-base font-medium tracking-wider text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching}
                    className="h-12 shrink-0 rounded-lg bg-blue-700 px-7 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    {searching ? 'Đang tra cứu...' : 'Xem kết quả'}
                  </button>
                </div>
              </div>

              {lookupError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{lookupError}</span>
                </div>
              )}
            </form>
          )}
        </section>

        {/* Student Result Section */}
        {result && (
          <section
            aria-label="Kết quả điểm chi tiết"
            className="mt-8 rounded-xl border border-slate-200 bg-white"
          >
            {/* Student Header Information */}
            <div className="border-b border-slate-200 px-6 py-6 sm:px-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Phiếu điểm cá nhân
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
                    {result.fullName}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
                    <span>
                      Mã HS:{' '}
                      <span className="font-mono font-medium text-slate-900">
                        {result.studentCode}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Ngày sinh:{' '}
                      <span className="font-mono font-medium text-slate-900">
                        {result.birthDate || '—'}
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      Lớp:{' '}
                      <span className="font-semibold text-slate-900">
                        {result.className}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="sm:text-right">
                  <p className="text-base font-bold text-blue-800">
                    Môn {result.subjectName}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {result.semester} · Năm học {result.academicYearName}
                  </p>
                </div>
              </div>
            </div>

            {/* Detailed Scores Table (Automatically hides empty TX columns) */}
            <div className="px-6 py-6 sm:px-8">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      {activeTxColumns.map((col) => (
                        <th
                          key={col.key}
                          className="px-4 py-3 text-center whitespace-nowrap"
                        >
                          {col.label}
                        </th>
                      ))}
                      <th className="px-4 py-3 text-center whitespace-nowrap">
                        Giữa kỳ (GK1)
                      </th>
                      <th className="px-4 py-3 text-center whitespace-nowrap">
                        Cuối kỳ (CK1)
                      </th>
                      {result.showDtbMhk && (
                        <th className="bg-blue-50/70 px-4 py-3 text-center text-blue-900 whitespace-nowrap">
                          ĐTB mhk
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100">
                      {activeTxColumns.map((col) => (
                        <td
                          key={col.key}
                          className="px-4 py-4 text-center font-mono text-base font-medium text-slate-900 tabular-nums"
                        >
                          {formatScore(col.value)}
                        </td>
                      ))}
                      <td className="px-4 py-4 text-center font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {formatScore(result.gk1)}
                      </td>
                      <td className="px-4 py-4 text-center font-mono text-base font-semibold text-slate-900 tabular-nums">
                        {formatScore(result.ck1)}
                      </td>
                      {result.showDtbMhk && (
                        <td className="bg-blue-50/40 px-4 py-4 text-center font-mono text-lg font-bold text-blue-800 tabular-nums">
                          {formatScore(result.dtbMhk)}
                        </td>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>

              {activeTxColumns.length === 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Chưa có cột điểm đánh giá thường xuyên (TX) nào được cập nhật.
                </p>
              )}

              {/* Teacher Comment Block (only rendered if non-empty) */}
              {result.teacherComment && result.teacherComment.trim() !== '' && (
                <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 px-5 py-4">
                  <p className="text-xs font-semibold text-slate-600">
                    Nhận xét của giáo viên
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-900">
                    {result.teacherComment}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        Hệ thống Tra cứu Điểm Kiểm tra Trực tuyến · Bảo mật thông tin cá nhân theo Mã học sinh
      </footer>
    </div>
  );
}
