# Hướng dẫn Triển khai Supabase & Vercel

## 1. Cấu hình Supabase
1. Tạo dự án mới trên [Supabase](https://supabase.com).
2. Mở **SQL Editor** và chạy toàn bộ nội dung file `supabase/schema.sql` để tạo:
   - Các bảng `academic_years`, `classes`, `subjects`, `students`, `grades` với ràng buộc `UNIQUE`.
   - Chính sách **Row Level Security (RLS)** bảo vệ dữ liệu từng giáo viên (`auth.uid() = teacher_id`) và chặn người dùng ẩn danh (`anon`) đọc trực tiếp bảng `students` và `grades`.
   - Hàm RPC bảo mật `lookup_student_grade(p_student_code, p_subject_id, p_semester)` chạy với `SECURITY DEFINER`, chỉ trả về duy nhất 1 bản ghi khớp chính xác `TRIM(student_code)` khi `is_published = true`.
3. Vào **Authentication → Users** để tạo tài khoản email/mật khẩu (hoặc bật Google OAuth) cho giáo viên.

## 2. Cấu hình Biến môi trường trên Vercel
Khi triển khai phiên bản kết nối trực tiếp Supabase lên Vercel (**Project Settings → Environment Variables**), khai báo các biến sau:

```env
VITE_SUPABASE_URL="https://<your-project-ref>.supabase.co"
VITE_SUPABASE_ANON_KEY="<your-supabase-anon-key>"
```

> **Lưu ý bảo mật:** Không bao giờ đưa `SUPABASE_SERVICE_ROLE_KEY` vào biến `VITE_*` phía trình duyệt. Mọi thao tác tra cứu công khai của học sinh đều đi qua `supabase.rpc('lookup_student_grade', ...)` với `VITE_SUPABASE_ANON_KEY`.
