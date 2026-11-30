-- =============================================================================
-- CỔNG TRA CỨU ĐIỂM KIỂM TRA TRỰC TUYẾN - SUPABASE POSTGRESQL SCHEMA, RLS & RPC
-- Chạy toàn bộ script này trong Supabase Dashboard -> SQL Editor
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Bảng Năm học (academic_years)
CREATE TABLE IF NOT EXISTS public.academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE, -- VD: '2022-2023', '2024-2025'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Bảng Lớp học (classes)
CREATE TABLE IF NOT EXISTS public.classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, -- VD: '12/10'
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT classes_name_year_teacher_unique UNIQUE (name, academic_year_id, teacher_id)
);

-- 3. Bảng Môn học (subjects)
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, -- VD: 'Tin học'
  teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subjects_name_teacher_unique UNIQUE (name, teacher_id)
);

-- 4. Bảng Học sinh (students)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code TEXT NOT NULL, -- Mã học sinh 10 số, VD: '2304858997'
  full_name TEXT NOT NULL,
  birth_date TEXT NOT NULL DEFAULT '', -- VD: '09/10/2008'
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT students_code_class_unique UNIQUE (student_code, class_id)
);

-- 5. Bảng Điểm (grades)
CREATE TABLE IF NOT EXISTS public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  semester TEXT NOT NULL, -- VD: 'Học kỳ 1'
  tx1 NUMERIC(4,2),
  tx2 NUMERIC(4,2),
  tx3 NUMERIC(4,2),
  tx4 NUMERIC(4,2),
  tx5 NUMERIC(4,2),
  gk1 NUMERIC(4,2),
  ck1 NUMERIC(4,2),
  dtb_mhk NUMERIC(4,2),
  teacher_comment TEXT NOT NULL DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  show_dtb_mhk BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT grades_student_subject_semester_unique UNIQUE (student_id, subject_id, semester)
);

-- Indexes tối ưu hiệu năng tra cứu theo Mã học sinh và bộ lọc giáo viên
CREATE INDEX IF NOT EXISTS idx_students_code_trimmed ON public.students (TRIM(student_code));
CREATE INDEX IF NOT EXISTS idx_students_class_id ON public.students (class_id);
CREATE INDEX IF NOT EXISTS idx_grades_lookup ON public.grades (subject_id, semester, is_published);
CREATE INDEX IF NOT EXISTS idx_classes_teacher ON public.classes (teacher_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_subjects_teacher ON public.subjects (teacher_id);

-- Trigger tự động cập nhật updated_at
CREATE OR REPLACE FUNCTION public.set_grades_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_grades_updated_at ON public.grades;
CREATE TRIGGER trg_grades_updated_at
  BEFORE UPDATE ON public.grades
  FOR EACH ROW
  EXECUTE FUNCTION public.set_grades_updated_at();

-- =============================================================================
-- 6. BẢO MẬT ROW LEVEL SECURITY (RLS) - CHỐNG LỘ DANH SÁCH LỚP
-- =============================================================================

ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;

-- Thu hồi toàn bộ quyền đọc trực tiếp của role anon trên bảng students và grades
REVOKE ALL ON TABLE public.students FROM anon;
REVOKE ALL ON TABLE public.grades FROM anon;

-- academic_years: Giáo viên đăng nhập được xem & tạo năm học
CREATE POLICY "Authenticated teachers can read academic years"
  ON public.academic_years FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "Authenticated teachers can insert academic years"
  ON public.academic_years FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

-- classes: Giáo viên chỉ quản lý lớp của chính mình (auth.uid() = teacher_id)
CREATE POLICY "Teachers manage own classes"
  ON public.classes FOR ALL
  TO authenticated
  USING (auth.uid() = teacher_id)
  WITH CHECK (auth.uid() = teacher_id);

-- subjects: Giáo viên chỉ quản lý môn học của chính mình (auth.uid() = teacher_id)
CREATE POLICY "Teachers manage own subjects"
  ON public.subjects FOR ALL
  TO authenticated
  USING (auth.uid() = teacher_id)
  WITH CHECK (auth.uid() = teacher_id);

-- students: Chỉ giáo viên sở hữu lớp mới được đọc/ghi học sinh trong lớp đó
CREATE POLICY "Teachers manage students in own classes"
  ON public.students FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.classes c
      WHERE c.id = students.class_id AND c.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.classes c
      WHERE c.id = students.class_id AND c.teacher_id = auth.uid()
    )
  );

-- grades: Chỉ giáo viên sở hữu môn học và lớp học mới được đọc/ghi điểm
CREATE POLICY "Teachers manage own grades"
  ON public.grades FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.subjects sub
      JOIN public.students stu ON stu.id = grades.student_id
      JOIN public.classes cls ON cls.id = stu.class_id
      WHERE sub.id = grades.subject_id
        AND sub.teacher_id = auth.uid()
        AND cls.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.subjects sub
      JOIN public.students stu ON stu.id = grades.student_id
      JOIN public.classes cls ON cls.id = stu.class_id
      WHERE sub.id = grades.subject_id
        AND sub.teacher_id = auth.uid()
        AND cls.teacher_id = auth.uid()
    )
  );

-- =============================================================================
-- 7. RPC FUNCTIONS BẢO MẬT (SECURITY DEFINER) CHO HỌC SINH TRA CỨU
-- =============================================================================

-- A. Lấy danh mục Năm học / Học kỳ / Môn học đang có điểm công bố (không lộ danh sách lớp hay HS)
CREATE OR REPLACE FUNCTION public.get_published_lookup_options()
RETURNS TABLE (
  academic_year_id UUID,
  academic_year_name TEXT,
  semester TEXT,
  subject_id UUID,
  subject_name TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT
    ay.id AS academic_year_id,
    ay.name AS academic_year_name,
    g.semester,
    sub.id AS subject_id,
    sub.name AS subject_name
  FROM public.grades g
  JOIN public.students stu ON stu.id = g.student_id
  JOIN public.classes cls ON cls.id = stu.class_id
  JOIN public.academic_years ay ON ay.id = cls.academic_year_id
  JOIN public.subjects sub ON sub.id = g.subject_id
  WHERE g.is_published = TRUE
  ORDER BY ay.name DESC, g.semester DESC, sub.name ASC;
$$;

-- B. Tra cứu điểm duy nhất 1 học sinh khớp chính xác TRIM(student_code) và is_published = true
CREATE OR REPLACE FUNCTION public.lookup_student_grade(
  p_student_code TEXT,
  p_subject_id UUID,
  p_semester TEXT
)
RETURNS TABLE (
  student_code TEXT,
  full_name TEXT,
  birth_date TEXT,
  class_name TEXT,
  subject_name TEXT,
  semester TEXT,
  academic_year_name TEXT,
  tx1 NUMERIC,
  tx2 NUMERIC,
  tx3 NUMERIC,
  tx4 NUMERIC,
  tx5 NUMERIC,
  gk1 NUMERIC,
  ck1 NUMERIC,
  dtb_mhk NUMERIC,
  show_dtb_mhk BOOLEAN,
  teacher_comment TEXT,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    stu.student_code,
    stu.full_name,
    stu.birth_date,
    cls.name AS class_name,
    sub.name AS subject_name,
    g.semester,
    ay.name AS academic_year_name,
    g.tx1,
    g.tx2,
    g.tx3,
    g.tx4,
    g.tx5,
    g.gk1,
    g.ck1,
    CASE WHEN g.show_dtb_mhk THEN g.dtb_mhk ELSE NULL END AS dtb_mhk,
    g.show_dtb_mhk,
    g.teacher_comment,
    g.updated_at
  FROM public.grades g
  JOIN public.students stu ON stu.id = g.student_id
  JOIN public.classes cls ON cls.id = stu.class_id
  JOIN public.academic_years ay ON ay.id = cls.academic_year_id
  JOIN public.subjects sub ON sub.id = g.subject_id
  WHERE TRIM(stu.student_code) = TRIM(p_student_code)
    AND g.subject_id = p_subject_id
    AND g.semester = TRIM(p_semester)
    AND g.is_published = TRUE
  ORDER BY ay.name DESC, g.updated_at DESC
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_published_lookup_options() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_student_grade(TEXT, UUID, TEXT) TO anon, authenticated;
