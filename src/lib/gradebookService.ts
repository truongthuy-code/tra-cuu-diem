import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreError';
import type {
  AcademicYearItem,
  ClassItem,
  GradeRowItem,
  ParsedSheetResult,
  PublicLookupOption,
  StudentLookupResult,
  SubjectItem,
  TeacherGradesResponse,
  TeacherMetaResponse,
} from '../types/gradebook';

// =============================================================================
// DETERMINISTIC ID HELPERS (Strictly matches ^[a-zA-Z0-9_-]+$, <= 128 chars)
// =============================================================================

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function asciiSlug(value: string, maxLen = 20): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (normalized || 'item').slice(0, maxLen);
}

function makeAcademicYearId(teacherId: string, yearName: string): string {
  const clean = yearName.trim();
  return `${teacherId}__y_${asciiSlug(clean, 16)}_${fnv1aHex(clean)}`;
}

function makeSubjectId(teacherId: string, subjectName: string): string {
  const clean = subjectName.trim();
  return `${teacherId}__s_${asciiSlug(clean, 18)}_${fnv1aHex(clean.toLowerCase())}`;
}

function makeClassId(teacherId: string, yearName: string, className: string): string {
  const key = `${yearName.trim()}|${className.trim().toLowerCase()}`;
  return `${teacherId}__c_${asciiSlug(className, 14)}_${fnv1aHex(key)}`;
}

function makeGradeId(
  teacherId: string,
  classId: string,
  subjectId: string,
  semester: string,
  studentCode: string
): string {
  const key = `${classId}|${subjectId}|${semester.trim().toLowerCase()}|${studentCode.trim()}`;
  return `${teacherId}__g_${fnv1aHex(key)}`;
}

function makeCatalogId(
  teacherId: string,
  academicYearId: string,
  subjectId: string,
  semester: string
): string {
  const key = `${academicYearId}|${subjectId}|${semester.trim().toLowerCase()}`;
  return `${teacherId}__cat_${fnv1aHex(key)}`;
}

export function makePublicLookupId(
  academicYearId: string,
  subjectId: string,
  semester: string,
  studentCode: string
): string {
  const cleanCode = studentCode.trim();
  const key = `${academicYearId}|${subjectId}|${semester.trim().toLowerCase()}|${cleanCode}`;
  return `lk_${fnv1aHex(key)}`;
}

function sanitizeScore(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(String(val).replace(',', '.'));
  if (!Number.isFinite(num) || num < 0 || num > 10) {
    throw new Error('Điểm số phải nằm trong khoảng từ 0 đến 10.');
  }
  return Math.round(num * 100) / 100;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val) {
    return val;
  }
  return new Date().toISOString();
}

interface FirestoreGradeDoc {
  teacherId: string;
  academicYearId: string;
  academicYearName: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  semester: string;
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
  updatedAt?: unknown;
}

class BatchQueue {
  private batches: WriteBatch[] = [];
  private currentBatch: WriteBatch | null = null;
  private currentOps = 0;
  private readonly maxOpsPerBatch = 400;

  private ensureBatch(): WriteBatch {
    if (!this.currentBatch || this.currentOps >= this.maxOpsPerBatch) {
      this.currentBatch = writeBatch(db);
      this.batches.push(this.currentBatch);
      this.currentOps = 0;
    }
    this.currentOps++;
    return this.currentBatch;
  }

  set(ref: ReturnType<typeof doc>, data: Record<string, unknown>, merge = false) {
    const batch = this.ensureBatch();
    if (merge) {
      batch.set(ref, data, { merge: true });
    } else {
      batch.set(ref, data);
    }
  }

  delete(ref: ReturnType<typeof doc>) {
    const batch = this.ensureBatch();
    batch.delete(ref);
  }

  async commitAll(pathForError: string) {
    try {
      for (const batch of this.batches) {
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathForError);
    }
  }
}

// =============================================================================
// PUBLIC STUDENT LOOKUP (Zero class rosters exposed; single-doc lookup only)
// =============================================================================

export async function fetchPublicLookupOptions(): Promise<PublicLookupOption[]> {
  const path = 'published_catalog';
  try {
    const q = query(
      collection(db, path),
      where('publishedCount', '>', 0)
    );
    const snap = await getDocs(q);
    const options: PublicLookupOption[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        academicYearId: String(data.academicYearId || ''),
        academicYearName: String(data.academicYearName || ''),
        semester: String(data.semester || ''),
        subjectId: String(data.subjectId || ''),
        subjectName: String(data.subjectName || ''),
      };
    });

    options.sort((a, b) => {
      const yearCmp = b.academicYearName.localeCompare(a.academicYearName, 'vi');
      if (yearCmp !== 0) return yearCmp;
      const semCmp = b.semester.localeCompare(a.semester, 'vi');
      if (semCmp !== 0) return semCmp;
      return a.subjectName.localeCompare(b.subjectName, 'vi');
    });

    return options;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function lookupPublicStudentGrade(params: {
  studentCode: string;
  subjectId: string;
  semester: string;
  academicYearId: string;
}): Promise<StudentLookupResult> {
  const trimmedCode = params.studentCode.trim();
  const lookupId = makePublicLookupId(
    params.academicYearId,
    params.subjectId,
    params.semester,
    trimmedCode
  );
  const path = `public_lookups/${lookupId}`;

  try {
    const snap = await getDoc(doc(db, 'public_lookups', lookupId));
    if (!snap.exists()) {
      throw new Error(
        'Không tìm thấy kết quả điểm phù hợp. Vui lòng kiểm tra lại Mã học sinh hoặc bảng điểm chưa được giáo viên công bố.'
      );
    }

    const data = snap.data();
    if (!data.isPublished) {
      throw new Error(
        'Bảng điểm này hiện chưa được giáo viên công bố.'
      );
    }

    const showDtbMhk = Boolean(data.showDtbMhk);
    return {
      studentCode: String(data.studentCode || trimmedCode),
      fullName: String(data.fullName || ''),
      birthDate: String(data.birthDate || ''),
      className: String(data.className || ''),
      subjectName: String(data.subjectName || ''),
      semester: String(data.semester || params.semester),
      academicYearName: String(data.academicYearName || ''),
      tx1: typeof data.tx1 === 'number' ? data.tx1 : null,
      tx2: typeof data.tx2 === 'number' ? data.tx2 : null,
      tx3: typeof data.tx3 === 'number' ? data.tx3 : null,
      tx4: typeof data.tx4 === 'number' ? data.tx4 : null,
      tx5: typeof data.tx5 === 'number' ? data.tx5 : null,
      gk1: typeof data.gk1 === 'number' ? data.gk1 : null,
      ck1: typeof data.ck1 === 'number' ? data.ck1 : null,
      dtbMhk: showDtbMhk && typeof data.dtbMhk === 'number' ? data.dtbMhk : null,
      showDtbMhk,
      teacherComment: String(data.teacherComment || ''),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Không tìm thấy kết quả điểm') ||
        error.message.includes('chưa được giáo viên công bố'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// =============================================================================
// TEACHER AUTH PROFILE SYNC
// =============================================================================

export async function syncTeacherProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}) {
  const path = `teachers/${params.uid}`;
  try {
    await setDoc(
      doc(db, 'teachers', params.uid),
      {
        uid: params.uid,
        email: params.email.slice(0, 200),
        displayName: params.displayName.slice(0, 150),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =============================================================================
// TEACHER MANAGEMENT OPERATIONS (Scoped strictly to teacherId == auth.uid)
// =============================================================================

async function recomputePublishedCatalog(
  teacherId: string,
  targets: Array<{
    academicYearId: string;
    academicYearName: string;
    subjectId: string;
    subjectName: string;
    semester: string;
  }>
) {
  if (targets.length === 0) return;

  const path = 'grades';
  let allTeacherGrades: FirestoreGradeDoc[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, path), where('teacherId', '==', teacherId))
    );
    allTeacherGrades = snap.docs.map((d) => d.data() as FirestoreGradeDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const queue = new BatchQueue();
  const seen = new Set<string>();

  for (const t of targets) {
    const catalogId = makeCatalogId(
      teacherId,
      t.academicYearId,
      t.subjectId,
      t.semester
    );
    if (seen.has(catalogId)) continue;
    seen.add(catalogId);

    const publishedCount = allTeacherGrades.filter(
      (g) =>
        g.academicYearId === t.academicYearId &&
        g.subjectId === t.subjectId &&
        g.semester === t.semester &&
        g.isPublished === true
    ).length;

    const ref = doc(db, 'published_catalog', catalogId);
    if (publishedCount > 0) {
      queue.set(ref, {
        teacherId,
        academicYearId: t.academicYearId,
        academicYearName: t.academicYearName.slice(0, 30),
        subjectId: t.subjectId,
        subjectName: t.subjectName.slice(0, 100),
        semester: t.semester.slice(0, 50),
        publishedCount,
        updatedAt: serverTimestamp(),
      });
    } else {
      queue.delete(ref);
    }
  }

  await queue.commitAll('published_catalog');
}

export async function fetchTeacherMeta(teacherId: string): Promise<TeacherMetaResponse> {
  try {
    const [yearsSnap, classesSnap, subjectsSnap, gradesSnap] = await Promise.all([
      getDocs(query(collection(db, 'academic_years'), where('teacherId', '==', teacherId))),
      getDocs(query(collection(db, 'classes'), where('teacherId', '==', teacherId))),
      getDocs(query(collection(db, 'subjects'), where('teacherId', '==', teacherId))),
      getDocs(query(collection(db, 'grades'), where('teacherId', '==', teacherId))),
    ]);

    const academicYears: AcademicYearItem[] = yearsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          isActive: data.isActive !== false,
        };
      })
      .sort((a, b) => b.name.localeCompare(a.name, 'vi'));

    const classes: ClassItem[] = classesSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          academicYearId: String(data.academicYearId || ''),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

    const subjects: SubjectItem[] = subjectsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    const semesterSet = new Set<string>();
    gradesSnap.docs.forEach((d) => {
      const sem = String(d.data().semester || '').trim();
      if (sem) semesterSet.add(sem);
    });

    const semesters =
      semesterSet.size > 0
        ? Array.from(semesterSet).sort((a, b) => a.localeCompare(b, 'vi'))
        : ['Học kỳ 1', 'Học kỳ 2'];

    return {
      academicYears,
      classes,
      subjects,
      semesters,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'teacher_meta');
  }
}

export async function fetchTeacherGrades(params: {
  teacherId: string;
  classId: string;
  subjectId: string;
  semester: string;
}): Promise<TeacherGradesResponse> {
  try {
    const [classSnap, subjectSnap, gradesSnap] = await Promise.all([
      getDoc(doc(db, 'classes', params.classId)),
      getDoc(doc(db, 'subjects', params.subjectId)),
      getDocs(
        query(
          collection(db, 'grades'),
          where('teacherId', '==', params.teacherId),
          where('classId', '==', params.classId)
        )
      ),
    ]);

    if (
      !classSnap.exists() ||
      !subjectSnap.exists() ||
      classSnap.data().teacherId !== params.teacherId ||
      subjectSnap.data().teacherId !== params.teacherId
    ) {
      return {
        rows: [],
        classInfo: null,
        subjectInfo: null,
        semester: params.semester,
        summary: {
          totalStudents: 0,
          publishedCount: 0,
          allPublished: false,
          showDtbMhk: true,
          averageDtb: null,
        },
      };
    }

    const classData = classSnap.data();
    const subjectData = subjectSnap.data();

    const rows: GradeRowItem[] = gradesSnap.docs
      .map((d) => ({ id: d.id, data: d.data() as FirestoreGradeDoc }))
      .filter(
        ({ data }) =>
          data.subjectId === params.subjectId && data.semester === params.semester
      )
      .map(({ id, data }) => ({
        gradeId: id,
        studentId: data.studentCode,
        studentCode: data.studentCode,
        fullName: data.fullName,
        birthDate: data.birthDate || '',
        tx1: typeof data.tx1 === 'number' ? data.tx1 : null,
        tx2: typeof data.tx2 === 'number' ? data.tx2 : null,
        tx3: typeof data.tx3 === 'number' ? data.tx3 : null,
        tx4: typeof data.tx4 === 'number' ? data.tx4 : null,
        tx5: typeof data.tx5 === 'number' ? data.tx5 : null,
        gk1: typeof data.gk1 === 'number' ? data.gk1 : null,
        ck1: typeof data.ck1 === 'number' ? data.ck1 : null,
        dtbMhk: typeof data.dtbMhk === 'number' ? data.dtbMhk : null,
        teacherComment: data.teacherComment || '',
        isPublished: Boolean(data.isPublished),
        showDtbMhk: data.showDtbMhk !== false,
        updatedAt: toIsoString(data.updatedAt),
      }))
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode, 'vi', { numeric: true }));

    const publishedCount = rows.filter((r) => r.isPublished).length;
    const validDtbs = rows
      .map((r) => r.dtbMhk)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const averageDtb =
      validDtbs.length > 0
        ? Math.round(
            (validDtbs.reduce((sum, v) => sum + v, 0) / validDtbs.length) * 100
          ) / 100
        : null;

    return {
      rows,
      classInfo: {
        id: classSnap.id,
        name: String(classData.name || ''),
        academicYearName: String(classData.academicYearName || ''),
      },
      subjectInfo: {
        id: subjectSnap.id,
        name: String(subjectData.name || ''),
      },
      semester: params.semester,
      summary: {
        totalStudents: rows.length,
        publishedCount,
        allPublished: rows.length > 0 && publishedCount === rows.length,
        showDtbMhk: rows.length > 0 ? rows.every((r) => r.showDtbMhk) : true,
        averageDtb,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'grades');
  }
}

export async function importTeacherSheetsToFirestore(params: {
  teacherId: string;
  sheets: ParsedSheetResult[];
  publishImmediately: boolean;
  showDtbMhk: boolean;
}) {
  const queue = new BatchQueue();
  const catalogTargets: Array<{
    academicYearId: string;
    academicYearName: string;
    subjectId: string;
    subjectName: string;
    semester: string;
  }> = [];

  let importedClasses = 0;
  let upsertedStudents = 0;
  let upsertedGrades = 0;
  let lastSelection: {
    academicYearId: string;
    classId: string;
    subjectId: string;
    semester: string;
  } | null = null;

  for (const sheet of params.sheets) {
    const yearName = sheet.academicYear.trim().slice(0, 30);
    const subjectName = sheet.subjectName.trim().slice(0, 100);
    const className = sheet.className.trim().slice(0, 50);
    const semester = sheet.semester.trim().slice(0, 50);

    if (!yearName || !subjectName || !className || !semester) continue;

    const academicYearId = makeAcademicYearId(params.teacherId, yearName);
    const subjectId = makeSubjectId(params.teacherId, subjectName);
    const classId = makeClassId(params.teacherId, yearName, className);

    queue.set(doc(db, 'academic_years', academicYearId), {
      teacherId: params.teacherId,
      name: yearName,
      isActive: true,
      updatedAt: serverTimestamp(),
    });

    queue.set(doc(db, 'subjects', subjectId), {
      teacherId: params.teacherId,
      name: subjectName,
      updatedAt: serverTimestamp(),
    });

    queue.set(doc(db, 'classes', classId), {
      teacherId: params.teacherId,
      name: className,
      academicYearId,
      academicYearName: yearName,
      updatedAt: serverTimestamp(),
    });

    importedClasses++;
    lastSelection = {
      academicYearId,
      classId,
      subjectId,
      semester,
    };

    catalogTargets.push({
      academicYearId,
      academicYearName: yearName,
      subjectId,
      subjectName,
      semester,
    });

    for (const student of sheet.students) {
      const studentCode = String(student.studentCode || '').trim().slice(0, 40);
      const fullName = String(student.fullName || '').trim().slice(0, 120);
      if (!studentCode || !fullName) continue;

      const birthDate = String(student.birthDate || '').trim().slice(0, 30);
      const tx1 = sanitizeScore(student.tx1);
      const tx2 = sanitizeScore(student.tx2);
      const tx3 = sanitizeScore(student.tx3);
      const tx4 = sanitizeScore(student.tx4);
      const tx5 = sanitizeScore(student.tx5);
      const gk1 = sanitizeScore(student.gk1);
      const ck1 = sanitizeScore(student.ck1);
      const dtbMhk = sanitizeScore(student.dtbMhk);
      const teacherComment = String(student.teacherComment || '').trim().slice(0, 500);

      const gradeId = makeGradeId(
        params.teacherId,
        classId,
        subjectId,
        semester,
        studentCode
      );
      const lookupId = makePublicLookupId(
        academicYearId,
        subjectId,
        semester,
        studentCode
      );

      queue.set(doc(db, 'grades', gradeId), {
        teacherId: params.teacherId,
        academicYearId,
        academicYearName: yearName,
        classId,
        className,
        subjectId,
        subjectName,
        semester,
        studentCode,
        fullName,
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
        isPublished: params.publishImmediately,
        showDtbMhk: params.showDtbMhk,
        updatedAt: serverTimestamp(),
      });

      const publicRef = doc(db, 'public_lookups', lookupId);
      if (params.publishImmediately) {
        queue.set(publicRef, {
          teacherId: params.teacherId,
          academicYearId,
          academicYearName: yearName,
          classId,
          className,
          subjectId,
          subjectName,
          semester,
          studentCode,
          fullName,
          birthDate,
          tx1,
          tx2,
          tx3,
          tx4,
          tx5,
          gk1,
          ck1,
          dtbMhk: params.showDtbMhk ? dtbMhk : null,
          showDtbMhk: params.showDtbMhk,
          teacherComment,
          isPublished: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        queue.delete(publicRef);
      }

      upsertedStudents++;
      upsertedGrades++;
    }
  }

  await queue.commitAll('grades');
  await recomputePublishedCatalog(params.teacherId, catalogTargets);

  return {
    importedClasses,
    upsertedStudents,
    upsertedGrades,
    lastSelection,
  };
}

export async function updateTeacherGradeInFirestore(params: {
  teacherId: string;
  gradeId: string;
  draft: {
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
}) {
  const gradeRef = doc(db, 'grades', params.gradeId);
  let snap;
  try {
    snap = await getDoc(gradeRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `grades/${params.gradeId}`);
  }

  if (!snap.exists() || snap.data().teacherId !== params.teacherId) {
    throw new Error('Không tìm thấy bản ghi điểm hoặc bạn không có quyền sửa.');
  }

  const existing = snap.data() as FirestoreGradeDoc;
  const tx1 = sanitizeScore(params.draft.tx1);
  const tx2 = sanitizeScore(params.draft.tx2);
  const tx3 = sanitizeScore(params.draft.tx3);
  const tx4 = sanitizeScore(params.draft.tx4);
  const tx5 = sanitizeScore(params.draft.tx5);
  const gk1 = sanitizeScore(params.draft.gk1);
  const ck1 = sanitizeScore(params.draft.ck1);
  const dtbMhk = sanitizeScore(params.draft.dtbMhk);
  const teacherComment = params.draft.teacherComment.trim().slice(0, 500);

  const queue = new BatchQueue();
  queue.set(gradeRef, {
    ...existing,
    tx1,
    tx2,
    tx3,
    tx4,
    tx5,
    gk1,
    ck1,
    dtbMhk,
    teacherComment,
    updatedAt: serverTimestamp(),
  });

  const lookupId = makePublicLookupId(
    existing.academicYearId,
    existing.subjectId,
    existing.semester,
    existing.studentCode
  );
  const publicRef = doc(db, 'public_lookups', lookupId);

  if (existing.isPublished) {
    queue.set(publicRef, {
      teacherId: params.teacherId,
      academicYearId: existing.academicYearId,
      academicYearName: existing.academicYearName,
      classId: existing.classId,
      className: existing.className,
      subjectId: existing.subjectId,
      subjectName: existing.subjectName,
      semester: existing.semester,
      studentCode: existing.studentCode,
      fullName: existing.fullName,
      birthDate: existing.birthDate || '',
      tx1,
      tx2,
      tx3,
      tx4,
      tx5,
      gk1,
      ck1,
      dtbMhk: existing.showDtbMhk ? dtbMhk : null,
      showDtbMhk: existing.showDtbMhk,
      teacherComment,
      isPublished: true,
      updatedAt: serverTimestamp(),
    });
  }

  await queue.commitAll(`grades/${params.gradeId}`);
}

export async function updateVisibilityInFirestore(params: {
  teacherId: string;
  scope: 'class' | 'subject';
  classId?: string;
  subjectId: string;
  semester: string;
  academicYearId?: string;
  isPublished?: boolean;
  showDtbMhk?: boolean;
}) {
  let snap;
  try {
    const constraints = [where('teacherId', '==', params.teacherId)];
    if (params.scope === 'class' && params.classId) {
      constraints.push(where('classId', '==', params.classId));
    } else {
      constraints.push(where('subjectId', '==', params.subjectId));
    }
    snap = await getDocs(query(collection(db, 'grades'), ...constraints));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'grades');
  }

  const matchingDocs = snap.docs.filter((d) => {
    const data = d.data() as FirestoreGradeDoc;
    if (data.subjectId !== params.subjectId) return false;
    if (data.semester !== params.semester) return false;
    if (
      params.scope === 'subject' &&
      params.academicYearId &&
      data.academicYearId !== params.academicYearId
    ) {
      return false;
    }
    return true;
  });

  if (matchingDocs.length === 0) {
    return { updatedCount: 0 };
  }

  const queue = new BatchQueue();
  const catalogTargets: Array<{
    academicYearId: string;
    academicYearName: string;
    subjectId: string;
    subjectName: string;
    semester: string;
  }> = [];

  for (const docSnap of matchingDocs) {
    const data = docSnap.data() as FirestoreGradeDoc;
    const nextPublished =
      typeof params.isPublished === 'boolean' ? params.isPublished : data.isPublished;
    const nextShowDtb =
      typeof params.showDtbMhk === 'boolean' ? params.showDtbMhk : data.showDtbMhk;

    queue.set(docSnap.ref, {
      ...data,
      isPublished: nextPublished,
      showDtbMhk: nextShowDtb,
      updatedAt: serverTimestamp(),
    });

    const lookupId = makePublicLookupId(
      data.academicYearId,
      data.subjectId,
      data.semester,
      data.studentCode
    );
    const publicRef = doc(db, 'public_lookups', lookupId);

    if (nextPublished) {
      queue.set(publicRef, {
        teacherId: params.teacherId,
        academicYearId: data.academicYearId,
        academicYearName: data.academicYearName,
        classId: data.classId,
        className: data.className,
        subjectId: data.subjectId,
        subjectName: data.subjectName,
        semester: data.semester,
        studentCode: data.studentCode,
        fullName: data.fullName,
        birthDate: data.birthDate || '',
        tx1: typeof data.tx1 === 'number' ? data.tx1 : null,
        tx2: typeof data.tx2 === 'number' ? data.tx2 : null,
        tx3: typeof data.tx3 === 'number' ? data.tx3 : null,
        tx4: typeof data.tx4 === 'number' ? data.tx4 : null,
        tx5: typeof data.tx5 === 'number' ? data.tx5 : null,
        gk1: typeof data.gk1 === 'number' ? data.gk1 : null,
        ck1: typeof data.ck1 === 'number' ? data.ck1 : null,
        dtbMhk: nextShowDtb && typeof data.dtbMhk === 'number' ? data.dtbMhk : null,
        showDtbMhk: nextShowDtb,
        teacherComment: data.teacherComment || '',
        isPublished: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      queue.delete(publicRef);
    }

    catalogTargets.push({
      academicYearId: data.academicYearId,
      academicYearName: data.academicYearName,
      subjectId: data.subjectId,
      subjectName: data.subjectName,
      semester: data.semester,
    });
  }

  await queue.commitAll('grades');
  await recomputePublishedCatalog(params.teacherId, catalogTargets);

  return { updatedCount: matchingDocs.length };
}

export async function deleteClassGradesInFirestore(params: {
  teacherId: string;
  classId: string;
  subjectId: string;
  semester: string;
}) {
  let snap;
  try {
    snap = await getDocs(
      query(
        collection(db, 'grades'),
        where('teacherId', '==', params.teacherId),
        where('classId', '==', params.classId)
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'grades');
  }

  const matchingDocs = snap.docs.filter((d) => {
    const data = d.data() as FirestoreGradeDoc;
    return data.subjectId === params.subjectId && data.semester === params.semester;
  });

  if (matchingDocs.length === 0) {
    return { deletedCount: 0 };
  }

  const queue = new BatchQueue();
  const catalogTargets: Array<{
    academicYearId: string;
    academicYearName: string;
    subjectId: string;
    subjectName: string;
    semester: string;
  }> = [];

  for (const docSnap of matchingDocs) {
    const data = docSnap.data() as FirestoreGradeDoc;
    queue.delete(docSnap.ref);

    const lookupId = makePublicLookupId(
      data.academicYearId,
      data.subjectId,
      data.semester,
      data.studentCode
    );
    queue.delete(doc(db, 'public_lookups', lookupId));

    catalogTargets.push({
      academicYearId: data.academicYearId,
      academicYearName: data.academicYearName,
      subjectId: data.subjectId,
      subjectName: data.subjectName,
      semester: data.semester,
    });
  }

  await queue.commitAll('grades');
  await recomputePublishedCatalog(params.teacherId, catalogTargets);

  return { deletedCount: matchingDocs.length };
}
