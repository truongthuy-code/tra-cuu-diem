import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  academicYears,
  classes,
  grades,
  students,
  subjects,
  users,
} from './schema.ts';
import type {
  ParsedSheetResult,
  PublicLookupOption,
  StudentLookupResult,
  TeacherGradesResponse,
  TeacherMetaResponse,
} from '../types/gradebook.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName || null,
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Không thể đồng bộ tài khoản giáo viên.', { cause: error });
  }
}

export async function getPublicLookupOptions(): Promise<PublicLookupOption[]> {
  try {
    const rows = await db
      .selectDistinct({
        academicYearId: academicYears.id,
        academicYearName: academicYears.name,
        semester: grades.semester,
        subjectId: subjects.id,
        subjectName: subjects.name,
      })
      .from(grades)
      .innerJoin(students, eq(grades.studentId, students.id))
      .innerJoin(classes, eq(students.classId, classes.id))
      .innerJoin(academicYears, eq(classes.academicYearId, academicYears.id))
      .innerJoin(subjects, eq(grades.subjectId, subjects.id))
      .where(eq(grades.isPublished, true))
      .orderBy(desc(academicYears.name), desc(grades.semester), asc(subjects.name));

    return rows;
  } catch (error) {
    console.error('Database error in getPublicLookupOptions:', error);
    throw new Error('Không thể tải danh sách môn học đang công bố.', { cause: error });
  }
}

/**
 * Secure single-student lookup equivalent to Supabase RPC lookup_student_grade.
 * Enforces exact TRIM(student_code) match, is_published = true, and LIMIT 1.
 * Never returns a class list or unpublished records.
 */
export async function lookupStudentGrade(params: {
  studentCode: string;
  subjectId: string;
  semester: string;
  academicYearId?: string;
}): Promise<StudentLookupResult | null> {
  try {
    const trimmedCode = params.studentCode.trim();
    const trimmedSemester = params.semester.trim();

    const conditions = [
      sql`TRIM(${students.studentCode}) = ${trimmedCode}`,
      eq(grades.subjectId, params.subjectId),
      eq(grades.semester, trimmedSemester),
      eq(grades.isPublished, true),
    ];

    if (params.academicYearId) {
      conditions.push(eq(classes.academicYearId, params.academicYearId));
    }

    const rows = await db
      .select({
        studentCode: students.studentCode,
        fullName: students.fullName,
        birthDate: students.birthDate,
        className: classes.name,
        subjectName: subjects.name,
        semester: grades.semester,
        academicYearName: academicYears.name,
        tx1: grades.tx1,
        tx2: grades.tx2,
        tx3: grades.tx3,
        tx4: grades.tx4,
        tx5: grades.tx5,
        gk1: grades.gk1,
        ck1: grades.ck1,
        dtbMhk: grades.dtbMhk,
        showDtbMhk: grades.showDtbMhk,
        teacherComment: grades.teacherComment,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .innerJoin(students, eq(grades.studentId, students.id))
      .innerJoin(classes, eq(students.classId, classes.id))
      .innerJoin(academicYears, eq(classes.academicYearId, academicYears.id))
      .innerJoin(subjects, eq(grades.subjectId, subjects.id))
      .where(and(...conditions))
      .orderBy(desc(academicYears.name), desc(grades.updatedAt))
      .limit(1);

    if (rows.length === 0) return null;

    const record = rows[0];
    return {
      ...record,
      // Enforce showDtbMhk on the server so hidden averages never leak over the wire
      dtbMhk: record.showDtbMhk ? record.dtbMhk : null,
      updatedAt: record.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Database error in lookupStudentGrade:', error);
    throw new Error('Không thể tra cứu điểm vào lúc này. Vui lòng thử lại sau.', {
      cause: error,
    });
  }
}

export async function getTeacherMeta(teacherId: string): Promise<TeacherMetaResponse> {
  try {
    const teacherClasses = await db
      .select({
        id: classes.id,
        name: classes.name,
        academicYearId: classes.academicYearId,
      })
      .from(classes)
      .where(eq(classes.teacherId, teacherId))
      .orderBy(asc(classes.name));

    const yearIds = Array.from(new Set(teacherClasses.map((c) => c.academicYearId)));
    const teacherYears =
      yearIds.length > 0
        ? await db
            .select({
              id: academicYears.id,
              name: academicYears.name,
              isActive: academicYears.isActive,
            })
            .from(academicYears)
            .where(inArray(academicYears.id, yearIds))
            .orderBy(desc(academicYears.name))
        : [];

    const teacherSubjects = await db
      .select({
        id: subjects.id,
        name: subjects.name,
      })
      .from(subjects)
      .where(eq(subjects.teacherId, teacherId))
      .orderBy(asc(subjects.name));

    const subjectIds = teacherSubjects.map((s) => s.id);
    const semesterRows =
      subjectIds.length > 0
        ? await db
            .selectDistinct({ semester: grades.semester })
            .from(grades)
            .where(inArray(grades.subjectId, subjectIds))
            .orderBy(asc(grades.semester))
        : [];

    const semesters =
      semesterRows.length > 0
        ? semesterRows.map((r) => r.semester)
        : ['Học kỳ 1', 'Học kỳ 2'];

    return {
      academicYears: teacherYears,
      classes: teacherClasses,
      subjects: teacherSubjects,
      semesters,
    };
  } catch (error) {
    console.error('Database error in getTeacherMeta:', error);
    throw new Error('Không thể tải danh mục lớp và môn học.', { cause: error });
  }
}

export async function getTeacherGrades(params: {
  teacherId: string;
  classId: string;
  subjectId: string;
  semester: string;
}): Promise<TeacherGradesResponse> {
  try {
    const [classRecord] = await db
      .select({
        id: classes.id,
        name: classes.name,
        academicYearName: academicYears.name,
      })
      .from(classes)
      .innerJoin(academicYears, eq(classes.academicYearId, academicYears.id))
      .where(and(eq(classes.id, params.classId), eq(classes.teacherId, params.teacherId)))
      .limit(1);

    const [subjectRecord] = await db
      .select({
        id: subjects.id,
        name: subjects.name,
      })
      .from(subjects)
      .where(
        and(eq(subjects.id, params.subjectId), eq(subjects.teacherId, params.teacherId))
      )
      .limit(1);

    if (!classRecord || !subjectRecord) {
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

    const gradeRows = await db
      .select({
        gradeId: grades.id,
        studentId: students.id,
        studentCode: students.studentCode,
        fullName: students.fullName,
        birthDate: students.birthDate,
        tx1: grades.tx1,
        tx2: grades.tx2,
        tx3: grades.tx3,
        tx4: grades.tx4,
        tx5: grades.tx5,
        gk1: grades.gk1,
        ck1: grades.ck1,
        dtbMhk: grades.dtbMhk,
        teacherComment: grades.teacherComment,
        isPublished: grades.isPublished,
        showDtbMhk: grades.showDtbMhk,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .innerJoin(students, eq(grades.studentId, students.id))
      .where(
        and(
          eq(students.classId, classRecord.id),
          eq(grades.subjectId, subjectRecord.id),
          eq(grades.semester, params.semester)
        )
      )
      .orderBy(asc(students.studentCode), asc(students.fullName));

    const formatted = gradeRows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
    }));

    const publishedCount = formatted.filter((r) => r.isPublished).length;
    const validDtbs = formatted
      .map((r) => r.dtbMhk)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const averageDtb =
      validDtbs.length > 0
        ? Math.round(
            (validDtbs.reduce((acc, v) => acc + v, 0) / validDtbs.length) * 100
          ) / 100
        : null;

    return {
      rows: formatted,
      classInfo: classRecord,
      subjectInfo: subjectRecord,
      semester: params.semester,
      summary: {
        totalStudents: formatted.length,
        publishedCount,
        allPublished: formatted.length > 0 && publishedCount === formatted.length,
        showDtbMhk: formatted.length > 0 ? formatted.every((r) => r.showDtbMhk) : true,
        averageDtb,
      },
    };
  } catch (error) {
    console.error('Database error in getTeacherGrades:', error);
    throw new Error('Không thể tải bảng điểm lớp học.', { cause: error });
  }
}

export async function importTeacherSheets(params: {
  teacherId: string;
  sheets: ParsedSheetResult[];
  publishImmediately: boolean;
  showDtbMhk: boolean;
}) {
  try {
    return await db.transaction(async (tx) => {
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
        const yearName = sheet.academicYear.trim();
        const subjectName = sheet.subjectName.trim();
        const className = sheet.className.trim();
        const semester = sheet.semester.trim();

        if (!yearName || !subjectName || !className || !semester) {
          continue;
        }

        // 1. Upsert Academic Year
        const [yearRow] = await tx
          .insert(academicYears)
          .values({ name: yearName, isActive: true })
          .onConflictDoUpdate({
            target: academicYears.name,
            set: { isActive: true },
          })
          .returning();

        // 2. Upsert Subject scoped to teacher
        const [subjectRow] = await tx
          .insert(subjects)
          .values({ name: subjectName, teacherId: params.teacherId })
          .onConflictDoUpdate({
            target: [subjects.name, subjects.teacherId],
            set: { name: subjectName },
          })
          .returning();

        // 3. Upsert Class scoped to teacher & academic year
        const [classRow] = await tx
          .insert(classes)
          .values({
            name: className,
            academicYearId: yearRow.id,
            teacherId: params.teacherId,
          })
          .onConflictDoUpdate({
            target: [classes.name, classes.academicYearId, classes.teacherId],
            set: { name: className },
          })
          .returning();

        importedClasses++;
        lastSelection = {
          academicYearId: yearRow.id,
          classId: classRow.id,
          subjectId: subjectRow.id,
          semester,
        };

        // 4. Upsert Students & Grades
        for (const s of sheet.students) {
          const code = String(s.studentCode || '').trim();
          const fullName = String(s.fullName || '').trim();
          if (!code || !fullName) continue;

          const [studentRow] = await tx
            .insert(students)
            .values({
              studentCode: code,
              fullName,
              birthDate: String(s.birthDate || '').trim(),
              classId: classRow.id,
            })
            .onConflictDoUpdate({
              target: [students.studentCode, students.classId],
              set: {
                fullName,
                birthDate: String(s.birthDate || '').trim(),
              },
            })
            .returning();

          upsertedStudents++;

          await tx
            .insert(grades)
            .values({
              studentId: studentRow.id,
              subjectId: subjectRow.id,
              semester,
              tx1: s.tx1,
              tx2: s.tx2,
              tx3: s.tx3,
              tx4: s.tx4,
              tx5: s.tx5,
              gk1: s.gk1,
              ck1: s.ck1,
              dtbMhk: s.dtbMhk,
              teacherComment: String(s.teacherComment || '').trim(),
              isPublished: params.publishImmediately,
              showDtbMhk: params.showDtbMhk,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [grades.studentId, grades.subjectId, grades.semester],
              set: {
                tx1: s.tx1,
                tx2: s.tx2,
                tx3: s.tx3,
                tx4: s.tx4,
                tx5: s.tx5,
                gk1: s.gk1,
                ck1: s.ck1,
                dtbMhk: s.dtbMhk,
                teacherComment: String(s.teacherComment || '').trim(),
                isPublished: params.publishImmediately,
                showDtbMhk: params.showDtbMhk,
                updatedAt: new Date(),
              },
            });

          upsertedGrades++;
        }
      }

      return {
        importedClasses,
        upsertedStudents,
        upsertedGrades,
        lastSelection,
      };
    });
  } catch (error) {
    console.error('Database error in importTeacherSheets:', error);
    throw new Error('Không thể nhập dữ liệu sổ điểm. Vui lòng kiểm tra lại định dạng file.', {
      cause: error,
    });
  }
}

export async function updateTeacherGrade(params: {
  teacherId: string;
  gradeId: string;
  patch: {
    tx1?: number | null;
    tx2?: number | null;
    tx3?: number | null;
    tx4?: number | null;
    tx5?: number | null;
    gk1?: number | null;
    ck1?: number | null;
    dtbMhk?: number | null;
    teacherComment?: string;
  };
}) {
  try {
    // Verify teacher ownership of this grade via subject and class
    const [existing] = await db
      .select({
        gradeId: grades.id,
      })
      .from(grades)
      .innerJoin(subjects, eq(grades.subjectId, subjects.id))
      .innerJoin(students, eq(grades.studentId, students.id))
      .innerJoin(classes, eq(students.classId, classes.id))
      .where(
        and(
          eq(grades.id, params.gradeId),
          eq(subjects.teacherId, params.teacherId),
          eq(classes.teacherId, params.teacherId)
        )
      )
      .limit(1);

    if (!existing) {
      return null;
    }

    const [updated] = await db
      .update(grades)
      .set({
        ...params.patch,
        updatedAt: new Date(),
      })
      .where(eq(grades.id, params.gradeId))
      .returning();

    return updated;
  } catch (error) {
    console.error('Database error in updateTeacherGrade:', error);
    throw new Error('Không thể cập nhật điểm số.', { cause: error });
  }
}

export async function updateGradeVisibility(params: {
  teacherId: string;
  scope: 'class' | 'subject';
  classId?: string;
  subjectId: string;
  semester: string;
  academicYearId?: string;
  isPublished?: boolean;
  showDtbMhk?: boolean;
}) {
  try {
    // Verify subject ownership
    const [ownedSubject] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(
        and(eq(subjects.id, params.subjectId), eq(subjects.teacherId, params.teacherId))
      )
      .limit(1);

    if (!ownedSubject) {
      return { updatedCount: 0 };
    }

    const classConditions = [eq(classes.teacherId, params.teacherId)];
    if (params.scope === 'class' && params.classId) {
      classConditions.push(eq(classes.id, params.classId));
    } else if (params.academicYearId) {
      classConditions.push(eq(classes.academicYearId, params.academicYearId));
    }

    const ownedClasses = await db
      .select({ id: classes.id })
      .from(classes)
      .where(and(...classConditions));

    const classIds = ownedClasses.map((c) => c.id);
    if (classIds.length === 0) {
      return { updatedCount: 0 };
    }

    const targetStudents = await db
      .select({ id: students.id })
      .from(students)
      .where(inArray(students.classId, classIds));

    const studentIds = targetStudents.map((s) => s.id);
    if (studentIds.length === 0) {
      return { updatedCount: 0 };
    }

    const setValues: Partial<typeof grades.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof params.isPublished === 'boolean') {
      setValues.isPublished = params.isPublished;
    }
    if (typeof params.showDtbMhk === 'boolean') {
      setValues.showDtbMhk = params.showDtbMhk;
    }

    const updated = await db
      .update(grades)
      .set(setValues)
      .where(
        and(
          inArray(grades.studentId, studentIds),
          eq(grades.subjectId, params.subjectId),
          eq(grades.semester, params.semester)
        )
      )
      .returning({ id: grades.id });

    return { updatedCount: updated.length };
  } catch (error) {
    console.error('Database error in updateGradeVisibility:', error);
    throw new Error('Không thể cập nhật trạng thái hiển thị bảng điểm.', { cause: error });
  }
}

export async function deleteClassGrades(params: {
  teacherId: string;
  classId: string;
  subjectId: string;
  semester: string;
}) {
  try {
    const [ownedClass] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(and(eq(classes.id, params.classId), eq(classes.teacherId, params.teacherId)))
      .limit(1);

    const [ownedSubject] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(
        and(eq(subjects.id, params.subjectId), eq(subjects.teacherId, params.teacherId))
      )
      .limit(1);

    if (!ownedClass || !ownedSubject) {
      return { deletedCount: 0 };
    }

    const classStudents = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.classId, ownedClass.id));

    const studentIds = classStudents.map((s) => s.id);
    if (studentIds.length === 0) return { deletedCount: 0 };

    const deleted = await db
      .delete(grades)
      .where(
        and(
          inArray(grades.studentId, studentIds),
          eq(grades.subjectId, ownedSubject.id),
          eq(grades.semester, params.semester)
        )
      )
      .returning({ id: grades.id });

    return { deletedCount: deleted.length };
  } catch (error) {
    console.error('Database error in deleteClassGrades:', error);
    throw new Error('Không thể xóa bảng điểm lớp học.', { cause: error });
  }
}
