export interface ParsedStudentRow {
  stt: number;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  birthDate: string;
  tx1: number | null;
  tx2: number | null;
  tx3: number | null;
  tx4: number | null;
  tx5: number | null;
  gk1: number | null;
  ck1: number | null;
  dtbMhk: number | null;
  teacherComment: string;
}

export interface ParsedSheetResult {
  sheetName: string;
  className: string;
  subjectName: string;
  semester: string;
  academicYear: string;
  rawTitleLine: string;
  rawClassLine: string;
  students: ParsedStudentRow[];
  warnings: string[];
}

export interface ParsedWorkbookResult {
  fileName: string;
  sheets: ParsedSheetResult[];
  skippedSheets: { sheetName: string; reason: string }[];
}

export interface AcademicYearItem {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ClassItem {
  id: string;
  name: string;
  academicYearId: string;
}

export interface SubjectItem {
  id: string;
  name: string;
}

export interface TeacherMetaResponse {
  academicYears: AcademicYearItem[];
  classes: ClassItem[];
  subjects: SubjectItem[];
  semesters: string[];
}

export interface GradeRowItem {
  gradeId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  birthDate: string;
  tx1: number | null;
  tx2: number | null;
  tx3: number | null;
  tx4: number | null;
  tx5: number | null;
  gk1: number | null;
  ck1: number | null;
  dtbMhk: number | null;
  teacherComment: string;
  isPublished: boolean;
  showDtbMhk: boolean;
  updatedAt: string;
}

export interface TeacherGradesResponse {
  rows: GradeRowItem[];
  classInfo: {
    id: string;
    name: string;
    academicYearName: string;
  } | null;
  subjectInfo: {
    id: string;
    name: string;
  } | null;
  semester: string;
  summary: {
    totalStudents: number;
    publishedCount: number;
    allPublished: boolean;
    showDtbMhk: boolean;
    averageDtb: number | null;
  };
}

export interface PublicLookupOption {
  academicYearId: string;
  academicYearName: string;
  semester: string;
  subjectId: string;
  subjectName: string;
}

export interface StudentLookupResult {
  studentCode: string;
  fullName: string;
  birthDate: string;
  className: string;
  subjectName: string;
  semester: string;
  academicYearName: string;
  tx1: number | null;
  tx2: number | null;
  tx3: number | null;
  tx4: number | null;
  tx5: number | null;
  gk1: number | null;
  ck1: number | null;
  dtbMhk: number | null;
  showDtbMhk: boolean;
  teacherComment: string;
  updatedAt: string;
}
