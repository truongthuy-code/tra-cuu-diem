import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicYears = pgTable('academic_years', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classes = pgTable(
  'classes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id, { onDelete: 'cascade' }),
    teacherId: text('teacher_id')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('classes_name_year_teacher_idx').on(
      table.name,
      table.academicYearId,
      table.teacherId
    ),
  ]
);

export const subjects = pgTable(
  'subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    teacherId: text('teacher_id')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('subjects_name_teacher_idx').on(table.name, table.teacherId),
  ]
);

export const students = pgTable(
  'students',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentCode: text('student_code').notNull(),
    fullName: text('full_name').notNull(),
    birthDate: text('birth_date').default('').notNull(),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('students_code_class_idx').on(table.studentCode, table.classId),
  ]
);

export const grades = pgTable(
  'grades',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    semester: text('semester').notNull(),
    tx1: doublePrecision('tx1'),
    tx2: doublePrecision('tx2'),
    tx3: doublePrecision('tx3'),
    tx4: doublePrecision('tx4'),
    tx5: doublePrecision('tx5'),
    gk1: doublePrecision('gk1'),
    ck1: doublePrecision('ck1'),
    dtbMhk: doublePrecision('dtb_mhk'),
    teacherComment: text('teacher_comment').default('').notNull(),
    isPublished: boolean('is_published').default(false).notNull(),
    showDtbMhk: boolean('show_dtb_mhk').default(true).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('grades_student_subject_semester_idx').on(
      table.studentId,
      table.subjectId,
      table.semester
    ),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  classes: many(classes),
  subjects: many(subjects),
}));

export const academicYearsRelations = relations(academicYears, ({ many }) => ({
  classes: many(classes),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  academicYear: one(academicYears, {
    fields: [classes.academicYearId],
    references: [academicYears.id],
  }),
  teacher: one(users, {
    fields: [classes.teacherId],
    references: [users.uid],
  }),
  students: many(students),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  teacher: one(users, {
    fields: [subjects.teacherId],
    references: [users.uid],
  }),
  grades: many(grades),
}));

export const studentsRelations = relations(students, ({ one, many }) => ({
  classItem: one(classes, {
    fields: [students.classId],
    references: [classes.id],
  }),
  grades: many(grades),
}));

export const gradesRelations = relations(grades, ({ one }) => ({
  student: one(students, {
    fields: [grades.studentId],
    references: [students.id],
  }),
  subject: one(subjects, {
    fields: [grades.subjectId],
    references: [subjects.id],
  }),
}));
