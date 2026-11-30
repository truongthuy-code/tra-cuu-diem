import React, { useState } from 'react';
import { LogIn, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface TeacherLoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function TeacherLoginModal({ open, onClose, onSuccess }: TeacherLoginModalProps) {
  const { signInWithGoogle } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onSuccess();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setError('Cửa sổ đăng nhập đã đóng. Vui lòng thử lại.');
      } else if (code === 'auth/unauthorized-domain') {
        setError(
          `Tên miền hiện tại (${window.location.hostname}) chưa được cấp phép trong Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'Phương thức đăng nhập Google chưa được bật trong Firebase Console → Authentication → Sign-in method.'
        );
      } else {
        setError('Không thể đăng nhập Google. Vui lòng cho phép cửa sổ bật lên (popup) và thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-login-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="teacher-login-title"
              className="text-lg font-bold tracking-tight text-slate-900"
            >
              Đăng nhập phân hệ Giáo viên
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý sổ điểm Excel đa sheet, chỉnh sửa điểm và công bố kết quả cho học sinh.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-600"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <p className="leading-relaxed">
              Dữ liệu lớp học, môn học và bảng điểm được phân tách độc lập theo từng tài khoản giáo viên. Học sinh chỉ xem được kết quả của cá nhân mình khi giáo viên bật công bố.
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <LogIn className="h-4 w-4" />
            <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập bằng tài khoản Google'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Quay lại tra cứu điểm
          </button>
        </div>
      </div>
    </div>
  );
}
