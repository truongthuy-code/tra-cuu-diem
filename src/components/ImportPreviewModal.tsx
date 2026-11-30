import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { ParsedSheetResult, ParsedWorkbookResult } from '../types/gradebook';

interface ImportPreviewModalProps {
  parsed: ParsedWorkbookResult | null;
  importing: boolean;
  onClose: () => void;
  onConfirmImport: (payload: {
    sheets: ParsedSheetResult[];
    publishImmediately: boolean;
    showDtbMhk: boolean;
  }) => Promise<void>;
}

function formatScore(v: number | null): string {
  if (v === null || v === undefined) return '—';
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

export function ImportPreviewModal({
  parsed,
  importing,
  onClose,
  onConfirmImport,
}: ImportPreviewModalProps) {
  const [editableSheets, setEditableSheets] = useState<ParsedSheetResult[]>([]);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [expandedSheet, setExpandedSheet] = useState<string | null>(null);
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [showDtbMhk, setShowDtbMhk] = useState(true);

  useEffect(() => {
    if (parsed) {
      setEditableSheets(parsed.sheets);
      setSelectedNames(new Set(parsed.sheets.map((s) => s.sheetName)));
      setExpandedSheet(parsed.sheets[0]?.sheetName || null);
    }
  }, [parsed]);

  if (!parsed) return null;

  const allSelected =
    editableSheets.length > 0 && selectedNames.size === editableSheets.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedNames(new Set());
    } else {
      setSelectedNames(new Set(editableSheets.map((s) => s.sheetName)));
    }
  };

  const toggleSheet = (sheetName: string) => {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(sheetName)) next.delete(sheetName);
      else next.add(sheetName);
      return next;
    });
  };

  const updateSheetField = (
    sheetName: string,
    field: 'className' | 'subjectName' | 'semester' | 'academicYear',
    value: string
  ) => {
    setEditableSheets((prev) =>
      prev.map((s) => (s.sheetName === sheetName ? { ...s, [field]: value } : s))
    );
  };

  const selectedSheets = editableSheets.filter((s) => selectedNames.has(s.sheetName));
  const totalSelectedStudents = selectedSheets.reduce(
    (sum, s) => sum + s.students.length,
    0
  );

  const summaryHeaderText =
    editableSheets.length > 0
      ? `Tìm thấy ${editableSheets.length} lớp: ${editableSheets
          .map((s) => `${s.className} (${s.students.length} HS)`)
          .join(', ')} — Môn ${editableSheets[0].subjectName} · ${editableSheets[0].semester} · Năm học ${editableSheets[0].academicYear}`
      : 'Không tìm thấy sheet lớp học hợp lệ trong file.';

  const handleConfirm = async () => {
    if (selectedSheets.length === 0) return;
    await onConfirmImport({
      sheets: selectedSheets,
      publishImmediately,
      showDtbMhk,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-preview-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <FileSpreadsheet className="h-4 w-4 text-blue-700" />
              <span className="truncate">{parsed.fileName}</span>
            </div>
            <h2
              id="import-preview-title"
              className="mt-1 font-display text-lg font-bold text-slate-900"
            >
              Xem trước dữ liệu sổ điểm đa sheet
            </h2>
            <p className="mt-1 text-sm text-slate-600">{summaryHeaderText}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng xem trước"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {editableSheets.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Chọn tất cả {editableSheets.length} lớp tìm thấy</span>
              </label>
              <span className="text-xs text-slate-500">
                Chế độ Upsert: Tự động tạo mới năm học/môn/lớp và cập nhật đè điểm theo Mã học sinh.
              </span>
            </div>
          )}

          {/* Sheet list */}
          <div className="space-y-4">
            {editableSheets.map((sheet) => {
              const isChecked = selectedNames.has(sheet.sheetName);
              const isExpanded = expandedSheet === sheet.sheetName;
              const previewRows = sheet.students.slice(0, 5);

              return (
                <div
                  key={sheet.sheetName}
                  className={`rounded-lg border transition-colors ${
                    isChecked
                      ? 'border-blue-300 bg-white'
                      : 'border-slate-200 bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSheet(sheet.sheetName)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        aria-label={`Chọn lớp ${sheet.className}`}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                          <span>Lớp {sheet.className}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-normal text-slate-600">
                            {sheet.students.length} học sinh
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-xs font-normal text-slate-500">
                            Sheet: {sheet.sheetName}
                          </span>
                        </div>
                        {sheet.rawTitleLine && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {sheet.rawTitleLine}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSheet(isExpanded ? null : sheet.sheetName)
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <span>{isExpanded ? 'Thu gọn' : 'Chi tiết & sửa thông tin'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-200 px-4 py-4 space-y-4">
                      {/* Editable detected metadata */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Tên lớp
                          </label>
                          <input
                            type="text"
                            value={sheet.className}
                            onChange={(e) =>
                              updateSheetField(sheet.sheetName, 'className', e.target.value)
                            }
                            className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Môn học
                          </label>
                          <input
                            type="text"
                            value={sheet.subjectName}
                            onChange={(e) =>
                              updateSheetField(sheet.sheetName, 'subjectName', e.target.value)
                            }
                            className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Học kỳ
                          </label>
                          <input
                            type="text"
                            value={sheet.semester}
                            onChange={(e) =>
                              updateSheetField(sheet.sheetName, 'semester', e.target.value)
                            }
                            className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Năm học
                          </label>
                          <input
                            type="text"
                            value={sheet.academicYear}
                            onChange={(e) =>
                              updateSheetField(sheet.sheetName, 'academicYear', e.target.value)
                            }
                            className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      {sheet.warnings.length > 0 && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 space-y-1">
                          {sheet.warnings.map((w, idx) => (
                            <p key={idx} className="flex items-start gap-1.5">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                              <span>{w}</span>
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Mini Preview Table (first 5 students) */}
                      <div className="overflow-x-auto rounded-md border border-slate-200">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                              <th className="px-2.5 py-2 font-semibold">STT</th>
                              <th className="px-2.5 py-2 font-semibold">Mã HS</th>
                              <th className="px-2.5 py-2 font-semibold">
                                Họ và tên (đã ghép cột C+D)
                              </th>
                              <th className="px-2.5 py-2 font-semibold">Ngày sinh</th>
                              <th className="px-2 py-2 text-right font-semibold">TX1</th>
                              <th className="px-2 py-2 text-right font-semibold">TX2</th>
                              <th className="px-2 py-2 text-right font-semibold">TX3</th>
                              <th className="px-2 py-2 text-right font-semibold">TX4</th>
                              <th className="px-2 py-2 text-right font-semibold">TX5</th>
                              <th className="px-2 py-2 text-right font-semibold">GK1</th>
                              <th className="px-2 py-2 text-right font-semibold">CK1</th>
                              <th className="px-2 py-2 text-right font-semibold">ĐTB</th>
                              <th className="px-2.5 py-2 font-semibold">Nhận xét</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {previewRows.map((row) => (
                              <tr key={`${sheet.sheetName}-${row.studentCode}`}>
                                <td className="px-2.5 py-2 font-mono text-slate-500 tabular-nums">
                                  {row.stt}
                                </td>
                                <td className="px-2.5 py-2 font-mono text-slate-800">
                                  {row.studentCode}
                                </td>
                                <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                                  {row.fullName}
                                </td>
                                <td className="px-2.5 py-2 font-mono text-slate-600">
                                  {row.birthDate || '—'}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {formatScore(row.tx1)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {formatScore(row.tx2)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {formatScore(row.tx3)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {formatScore(row.tx4)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono tabular-nums">
                                  {formatScore(row.tx5)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono font-medium tabular-nums">
                                  {formatScore(row.gk1)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono font-medium tabular-nums">
                                  {formatScore(row.ck1)}
                                </td>
                                <td className="px-2 py-2 text-right font-mono font-semibold text-blue-800 tabular-nums">
                                  {formatScore(row.dtbMhk)}
                                </td>
                                <td className="max-w-[180px] truncate px-2.5 py-2 text-slate-600">
                                  {row.teacherComment || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {sheet.students.length > 5 && (
                        <p className="text-xs text-slate-500">
                          Đang hiển thị 5/{sheet.students.length} học sinh đầu tiên của lớp {sheet.className}.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {parsed.skippedSheets.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-700">
                Các sheet đã bỏ qua ({parsed.skippedSheets.length})
              </p>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                {parsed.skippedSheets.map((sk) => (
                  <li key={sk.sheetName}>
                    <span className="font-mono font-medium">{sk.sheetName}</span>: {sk.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-col gap-4 border-t border-slate-200 bg-slate-50 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={publishImmediately}
                onChange={(e) => setPublishImmediately(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Công bố điểm ngay cho học sinh</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showDtbMhk}
                onChange={(e) => setShowDtbMhk(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Hiển thị cột ĐTB mhk</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={importing || selectedSheets.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {importing ? (
                <>
                  <Upload className="h-4 w-4 animate-bounce" />
                  <span>Đang lưu dữ liệu...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>
                    Nhập {selectedSheets.length} lớp ({totalSelectedStudents} HS)
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
