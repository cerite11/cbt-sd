import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type DatabaseType from 'better-sqlite3';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface AdminConfigRow {
  id: number;
  password_hash: string | null;
  proctor_pin_hash: string | null;
  school_name: string;
  updated_at: string;
}

export interface TeacherRow {
  id: string;
  nip: string;
  name: string;
  role_type: string;
  class_level: string;
  subject: string;
  created_at: string;
}

export interface StudentRow {
  id: string;
  nisn: string;
  name: string;
  class_level: string;
  fase_group: string;
  password_hash: string;
  created_at: string;
}

export interface QuestionRow {
  id: string;
  subject: string;
  class_level: string;
  type: string;
  prompt: string;
  image_url: string | null;
  is_rtl: boolean | number;
  options_json: unknown;
  correct_answer: string;
  points: number;
  created_at: string;
}

export interface ExamRow {
  id: string;
  title: string;
  subject: string;
  teacher_name: string;
  class_level: string;
  fase_group: string;
  duration_minutes: number;
  token: string;
  start_time: string;
  end_time: string;
  max_violations: number;
  shuffle_questions: boolean | number;
  shuffle_options: boolean | number;
  allow_calculator: boolean | number;
  show_result: boolean | number;
  is_active: boolean | number;
  seb_password: string;
  question_ids_json: unknown;
  created_at: string;
}

export interface SessionRow {
  id: string;
  exam_id: string;
  student_id: string;
  status: string;
  started_at: string;
  ends_at: string;
  submitted_at: string | null;
  violation_count: number;
  violations_json: unknown;
  answers_json: unknown;
  doubtful_json: unknown;
  score: number | null;
  max_score: number | null;
  essay_scores_json: unknown;
  active_device_token: string;
  updated_at: string;
}

export interface SessionWithStudentRow extends SessionRow {
  nisn: string;
  student_name: string;
  class_level: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function mapClassToFase(classLevel: string): string {
  if (classLevel === 'Kelas 1' || classLevel === 'Kelas 2') return 'Kelas 1-2 (Fase A)';
  if (classLevel === 'Kelas 3' || classLevel === 'Kelas 4') return 'Kelas 3-4 (Fase B)';
  return 'Kelas 5-6 (Fase C)';
}

export function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function buildSeedStudents(now: string) {
  return [
    { id: 'stu-1', nisn: '1001001', name: 'Ahmad Rizki Pratama', class_level: 'Kelas 5' },
    { id: 'stu-2', nisn: '1001002', name: 'Siti Aisyah Putri', class_level: 'Kelas 5' },
    { id: 'stu-3', nisn: '1001003', name: 'Budi Santoso', class_level: 'Kelas 6' },
    { id: 'stu-4', nisn: '1002001', name: 'Nadia Kusuma', class_level: 'Kelas 3' },
    { id: 'stu-5', nisn: '1003001', name: 'Rafi Ramadhan', class_level: 'Kelas 2' },
    { id: 'stu-6', nisn: '1001004', name: 'Dewi Lestari', class_level: 'Kelas 5' },
  ].map((s) => ({
    ...s,
    fase_group: mapClassToFase(s.class_level),
    password_hash: hashPassword(s.nisn),
    created_at: now,
  }));
}

function buildSeedQuestions(now: string) {
  return [
    {
      id: 'q-sd-1',
      subject: 'Matematika',
      class_level: 'Kelas 5',
      type: 'multiple_choice',
      prompt: 'Hasil penjumlahan pecahan dari $\\frac{2}{5} + \\frac{1}{5}$ adalah ...',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: '$\\frac{3}{5}$' },
        { key: 'B', text: '$\\frac{3}{10}$' },
        { key: 'C', text: '$\\frac{2}{10}$' },
        { key: 'D', text: '$\\frac{4}{5}$' },
      ],
      correct_answer: 'A',
      points: 20,
      created_at: now,
    },
    {
      id: 'q-sd-2',
      subject: 'Matematika',
      class_level: 'Kelas 5',
      type: 'multiple_choice',
      prompt: 'Perhatikan gambar bangun datar di atas! Jika panjang sisi persegi berwarna biru adalah $8\\text{ cm}$, maka luas persegi tersebut adalah ...',
      image_url: '/src/assets/images/soal_bangun_datar_sd_1795745363055.jpg',
      is_rtl: false,
      options: [
        { key: 'A', text: '$32\\text{ cm}^2$' },
        { key: 'B', text: '$64\\text{ cm}^2$' },
        { key: 'C', text: '$16\\text{ cm}^2$' },
        { key: 'D', text: '$24\\text{ cm}^2$' },
      ],
      correct_answer: 'B',
      points: 20,
      created_at: now,
    },
    {
      id: 'q-sd-3',
      subject: 'IPAS',
      class_level: 'Kelas 5',
      type: 'multiple_choice',
      prompt: 'Perhatikan gambar tumbuhan di atas! Bagian tumbuhan yang berfungsi menyerap air dan zat hara dari dalam tanah untuk membantu proses fotosintesis adalah ...',
      image_url: '/src/assets/images/soal_fotosintesis_sd_1795745363528.jpg',
      is_rtl: false,
      options: [
        { key: 'A', text: 'Akar' },
        { key: 'B', text: 'Batang' },
        { key: 'C', text: 'Kelopak Bunga' },
        { key: 'D', text: 'Buah' },
      ],
      correct_answer: 'A',
      points: 20,
      created_at: now,
    },
    {
      id: 'q-sd-4',
      subject: 'Matematika',
      class_level: 'Kelas 5',
      type: 'true_false',
      prompt: 'Bilangan $2$ adalah bilangan prima terkecil dan merupakan satu-satunya bilangan prima yang genap.',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: 'Benar' },
        { key: 'B', text: 'Salah' },
      ],
      correct_answer: 'A',
      points: 10,
      created_at: now,
    },
    {
      id: 'q-sd-5',
      subject: 'Pendidikan Pancasila',
      class_level: 'Kelas 5',
      type: 'multiple_choice',
      prompt: 'Sila ketiga Pancasila yang berbunyi "Persatuan Indonesia" dilambangkan dengan gambar ...',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: 'Bintang Emas' },
        { key: 'B', text: 'Rantai Baja' },
        { key: 'C', text: 'Pohon Beringin' },
        { key: 'D', text: 'Padi dan Kapas' },
      ],
      correct_answer: 'C',
      points: 15,
      created_at: now,
    },
    {
      id: 'q-sd-6',
      subject: 'PAI & Budi Pekerti',
      class_level: 'Kelas 5',
      type: 'multiple_choice',
      prompt: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — Arti yang tepat dari lafaz basmalah tersebut adalah ...',
      image_url: null,
      is_rtl: true,
      options: [
        { key: 'A', text: 'Dengan menyebut nama Allah Yang Maha Pengasih lagi Maha Penyayang' },
        { key: 'B', text: 'Segala puji bagi Allah Tuhan semesta alam' },
        { key: 'C', text: 'Hanya kepada Engkaulah kami menyembah' },
        { key: 'D', text: 'Tunjukilah kami jalan yang lurus' },
      ],
      correct_answer: 'A',
      points: 15,
      created_at: now,
    },
    {
      id: 'q-sd-7',
      subject: 'Matematika',
      class_level: 'Kelas 3',
      type: 'multiple_choice',
      prompt: 'Ibu membeli $3$ kotak pensil. Setiap kotak berisi $12$ batang pensil. Jumlah seluruh pensil yang dibeli Ibu adalah ...',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: '$24$ pensil' },
        { key: 'B', text: '$36$ pensil' },
        { key: 'C', text: '$15$ pensil' },
        { key: 'D', text: '$48$ pensil' },
      ],
      correct_answer: 'B',
      points: 50,
      created_at: now,
    },
    {
      id: 'q-sd-8',
      subject: 'Bahasa Indonesia',
      class_level: 'Kelas 2',
      type: 'multiple_choice',
      prompt: 'Kalimat berikut yang menggunakan huruf kapital dengan benar adalah ...',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: 'Rafi dan Budi bermain bola di lapangan.' },
        { key: 'B', text: 'rafi dan budi bermain bola di Lapangan.' },
        { key: 'C', text: 'Rafi dan budi Bermain Bola di lapangan.' },
        { key: 'D', text: 'rafi Dan Budi bermain bola Di lapangan.' },
      ],
      correct_answer: 'A',
      points: 50,
      created_at: now,
    },
    {
      id: 'q-sd-9',
      subject: 'Matematika',
      class_level: 'Kelas 2',
      type: 'multiple_choice',
      prompt: 'Hasil dari $25 + 17$ adalah ...',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: '32' },
        { key: 'B', text: '41' },
        { key: 'C', text: '42' },
        { key: 'D', text: '52' },
      ],
      correct_answer: 'C',
      points: 50,
      created_at: now,
    },
    {
      id: 'q-sd-10',
      subject: 'IPAS',
      class_level: 'Kelas 3',
      type: 'true_false',
      prompt: 'Air yang dipanaskan terus-menerus akan berubah wujud menjadi uap air (menguap).',
      image_url: null,
      is_rtl: false,
      options: [
        { key: 'A', text: 'Benar' },
        { key: 'B', text: 'Salah' },
      ],
      correct_answer: 'A',
      points: 50,
      created_at: now,
    },
  ];
}

function buildSeedExams(nowDate: Date) {
  const start = new Date(nowDate.getTime() - 60 * 60 * 1000).toISOString();
  const end = new Date(nowDate.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const created = nowDate.toISOString();
  return [
    {
      id: 'exam-sd-fase-c',
      title: 'Asesmen Sumatif Tengah Semester — Kelas 5',
      subject: 'Matematika & IPAS Terpadu',
      teacher_name: 'Ibu Sri Wahyuni, S.Pd.',
      class_level: 'Kelas 5',
      fase_group: 'Kelas 5-6 (Fase C)',
      duration_minutes: 45,
      token: 'SD2026',
      start_time: start,
      end_time: end,
      max_violations: 3,
      shuffle_questions: true,
      shuffle_options: true,
      allow_calculator: true,
      show_result: true,
      is_active: true,
      seb_password: 'ujian2026',
      question_ids: ['q-sd-1', 'q-sd-2', 'q-sd-3', 'q-sd-4', 'q-sd-5', 'q-sd-6'],
      created_at: created,
    },
    {
      id: 'exam-sd-fase-b',
      title: 'Latihan Asesmen Literasi & Numerasi — Kelas 3',
      subject: 'Matematika & IPAS',
      teacher_name: 'Bapak Hendra Wijaya, S.Pd.',
      class_level: 'Kelas 3',
      fase_group: 'Kelas 3-4 (Fase B)',
      duration_minutes: 30,
      token: 'FASEB1',
      start_time: start,
      end_time: end,
      max_violations: 3,
      shuffle_questions: true,
      shuffle_options: true,
      allow_calculator: false,
      show_result: true,
      is_active: true,
      seb_password: 'ujian2026',
      question_ids: ['q-sd-7', 'q-sd-10'],
      created_at: created,
    },
    {
      id: 'exam-sd-fase-a',
      title: 'Kuis Ceria Membaca & Berhitung — Kelas 2',
      subject: 'Bahasa Indonesia & Matematika',
      teacher_name: 'Ibu Kartika Sari, S.Pd.',
      class_level: 'Kelas 2',
      fase_group: 'Kelas 1-2 (Fase A)',
      duration_minutes: 20,
      token: 'FASEA1',
      start_time: start,
      end_time: end,
      max_violations: 3,
      shuffle_questions: false,
      shuffle_options: false,
      allow_calculator: false,
      show_result: true,
      is_active: true,
      seb_password: 'ujian2026',
      question_ids: ['q-sd-8', 'q-sd-9'],
      created_at: created,
    },
  ];
}

function buildSeedTeachers(now: string): TeacherRow[] {
  return [
    {
      id: 'tch-sd-1',
      nip: '198604122010012004',
      name: 'Ibu Dewi Lestari, S.Pd.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 1',
      subject: 'Tematik / Guru Kelas 1',
      created_at: now,
    },
    {
      id: 'tch-sd-2',
      nip: '198807192014022002',
      name: 'Ibu Kartika Sari, S.Pd.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 2',
      subject: 'Bahasa Indonesia & Matematika',
      created_at: now,
    },
    {
      id: 'tch-sd-3',
      nip: '198509032011011007',
      name: 'Bapak Hendra Wijaya, S.Pd.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 3',
      subject: 'Matematika & IPAS',
      created_at: now,
    },
    {
      id: 'tch-sd-4',
      nip: '199002152019032011',
      name: 'Ibu Rina Kusuma, S.Pd.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 4',
      subject: 'Tematik / Guru Kelas 4',
      created_at: now,
    },
    {
      id: 'tch-sd-5',
      nip: '198411222009022005',
      name: 'Ibu Sri Wahyuni, S.Pd.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 5',
      subject: 'Matematika & IPAS Terpadu',
      created_at: now,
    },
    {
      id: 'tch-sd-6',
      nip: '198305102008011009',
      name: 'Bapak Ahmad Fauzi, S.Pd.SD.',
      role_type: 'Wali Kelas',
      class_level: 'Kelas 6',
      subject: 'Guru Kelas 6 & Ujian Sekolah',
      created_at: now,
    },
  ];
}

export interface CbtStore {
  mode: 'supabase' | 'sqlite';
  init(): Promise<void>;
  getSchoolConfig(): Promise<AdminConfigRow>;
  claimAdminSetup(pwHash: string, pinHash: string, schoolName: string, now: string): Promise<boolean>;
  updateSchoolSettings(schoolName: string, proctorPinHash: string | null, now: string): Promise<void>;
  getOverviewCounts(): Promise<{
    totalTeachers: number;
    totalStudents: number;
    totalQuestions: number;
    activeExams: number;
    activeSessions: number;
    lockedSessions: number;
  }>;
  getActiveExamCountsByFase(): Promise<Map<string, number>>;
  listTeachers(): Promise<{ teachers: TeacherRow[]; tableReady: boolean }>;
  getTeacherById(id: string): Promise<TeacherRow | null>;
  createTeacher(row: TeacherRow): Promise<void>;
  importTeachers(rows: TeacherRow[]): Promise<number>;
  updateTeacher(
    id: string,
    data: { nip: string; name: string; role_type: string; class_level: string; subject: string }
  ): Promise<TeacherRow | null>;
  deleteTeacher(id: string): Promise<void>;
  listStudents(): Promise<StudentRow[]>;
  getStudentById(id: string): Promise<StudentRow | null>;
  getStudentByNisn(nisn: string): Promise<StudentRow | null>;
  createStudent(row: StudentRow): Promise<void>;
  importStudents(rows: StudentRow[]): Promise<number>;
  updateStudent(id: string, data: { name: string; class_level: string; fase_group: string; password_hash: string }): Promise<void>;
  updateStudentPassword(id: string, passwordHash: string): Promise<void>;
  deleteStudent(id: string): Promise<void>;
  listQuestions(): Promise<QuestionRow[]>;
  getQuestionById(id: string): Promise<QuestionRow | null>;
  getQuestionsByIds(ids: string[]): Promise<QuestionRow[]>;
  createQuestion(row: {
    id: string;
    subject: string;
    class_level: string;
    type: string;
    prompt: string;
    image_url: string | null;
    is_rtl: boolean;
    options: unknown[];
    correct_answer: string;
    points: number;
    created_at: string;
  }): Promise<QuestionRow>;
  importQuestions(
    items: Array<{
      id: string;
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      options: unknown[];
      correct_answer: string;
      points: number;
      created_at: string;
    }>
  ): Promise<number>;
  updateQuestion(
    id: string,
    data: {
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      image_url: string | null;
      is_rtl: boolean;
      options: unknown[];
      correct_answer: string;
      points: number;
    }
  ): Promise<QuestionRow | null>;
  deleteQuestion(id: string): Promise<void>;
  listExams(): Promise<ExamRow[]>;
  listActiveExamsForStudent(classLevel: string, faseGroup: string): Promise<ExamRow[]>;
  getExamById(id: string): Promise<ExamRow | null>;
  createExam(data: {
    id: string;
    title: string;
    subject: string;
    teacher_name: string;
    class_level: string;
    fase_group: string;
    duration_minutes: number;
    token: string;
    start_time: string;
    end_time: string;
    max_violations: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    allow_calculator: boolean;
    show_result: boolean;
    is_active: boolean;
    seb_password: string;
    question_ids: string[];
    created_at: string;
  }): Promise<ExamRow>;
  updateExam(
    id: string,
    data: {
      title: string;
      subject: string;
      teacher_name: string;
      class_level: string;
      fase_group: string;
      duration_minutes: number;
      token: string;
      start_time: string;
      end_time: string;
      max_violations: number;
      shuffle_questions: boolean;
      shuffle_options: boolean;
      allow_calculator: boolean;
      show_result: boolean;
      is_active: boolean;
      seb_password: string;
      question_ids: string[];
    }
  ): Promise<ExamRow | null>;
  updateExamToken(id: string, token: string): Promise<boolean>;
  deleteExam(id: string): Promise<void>;
  listSessionsByStudent(studentId: string): Promise<SessionRow[]>;
  getSessionByExamAndStudent(examId: string, studentId: string): Promise<SessionRow | null>;
  getSessionById(sessionId: string): Promise<SessionRow | null>;
  getSessionByIdAndStudent(sessionId: string, studentId: string): Promise<SessionRow | null>;
  listSessionsWithStudentsByExam(examId: string): Promise<SessionWithStudentRow[]>;
  createSession(data: {
    id: string;
    exam_id: string;
    student_id: string;
    status: string;
    started_at: string;
    ends_at: string;
    active_device_token: string;
    updated_at: string;
  }): Promise<SessionRow>;
  updateSessionFields(id: string, patch: Record<string, unknown>): Promise<boolean>;
  unlockLockedSession(id: string, now: string): Promise<boolean>;
  saveUploadedImage(filename: string, buffer: Buffer, mimeType: string): Promise<string>;
}

// --- Supabase Implementation ---
class SupabaseStore implements CbtStore {
  mode: 'supabase' = 'supabase';
  private client: SupabaseClient;
  private uploadsDir: string;
  private bucketName = 'question-images';

  constructor(url: string, serviceKey: string, uploadsDir: string) {
    this.client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.uploadsDir = uploadsDir;
  }

  private assertNoErr(error: { message: string } | null, context: string) {
    if (error) {
      throw new Error(`Supabase (${context}): ${error.message}`);
    }
  }

  private isMissingTeachersTable(error: { code?: string; message?: string; status?: number } | null): boolean {
    if (!error) return false;
    const msg = error.message || '';
    return (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.status === 404 ||
      (!msg && !error.code) ||
      /teachers.*does not exist/i.test(msg) ||
      /Could not find the table.*teachers/i.test(msg) ||
      /schema cache/i.test(msg)
    );
  }

  async init(): Promise<void> {
    // Ensure bucket exists (best-effort)
    try {
      const { data: buckets } = await this.client.storage.listBuckets();
      if (buckets && !buckets.some((b) => b.name === this.bucketName)) {
        await this.client.storage.createBucket(this.bucketName, { public: true });
      }
    } catch {
      // Ignore if bucket creation lacks permission; user can create it in Storage UI
    }

    await this.getSchoolConfig();

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();

    // Seed teachers if table already exists (never crash startup if table has not been created yet)
    try {
      const { count: tchCount, error: tchErr } = await this.client
        .from('teachers')
        .select('id', { count: 'exact' })
        .limit(1);
      if (!tchErr && (tchCount ?? 0) === 0) {
        await this.client.from('teachers').insert(buildSeedTeachers(nowIso));
      }
    } catch {
      // Ignore if teachers table does not exist yet in Supabase
    }

    const { count: stuCount, error: stuErr } = await this.client
      .from('students')
      .select('id', { count: 'exact', head: true });
    this.assertNoErr(stuErr, 'students count');

    if ((stuCount ?? 0) === 0) {
      const { error } = await this.client.from('students').insert(buildSeedStudents(nowIso));
      this.assertNoErr(error, 'seed students');
    }

    const { count: qCount, error: qErr } = await this.client
      .from('questions')
      .select('id', { count: 'exact', head: true });
    this.assertNoErr(qErr, 'questions count');

    if ((qCount ?? 0) === 0) {
      const seedQ = buildSeedQuestions(nowIso).map((q) => ({
        id: q.id,
        subject: q.subject,
        class_level: q.class_level,
        type: q.type,
        prompt: q.prompt,
        image_url: q.image_url,
        is_rtl: q.is_rtl,
        options_json: q.options,
        correct_answer: q.correct_answer,
        points: q.points,
        created_at: q.created_at,
      }));
      const { error } = await this.client.from('questions').insert(seedQ);
      this.assertNoErr(error, 'seed questions');
    }

    const { count: exCount, error: exErr } = await this.client
      .from('exams')
      .select('id', { count: 'exact', head: true });
    this.assertNoErr(exErr, 'exams count');

    if ((exCount ?? 0) === 0) {
      const seedEx = buildSeedExams(nowDate).map((e) => ({
        id: e.id,
        title: e.title,
        subject: e.subject,
        teacher_name: e.teacher_name,
        class_level: e.class_level,
        fase_group: e.fase_group,
        duration_minutes: e.duration_minutes,
        token: e.token,
        start_time: e.start_time,
        end_time: e.end_time,
        max_violations: e.max_violations,
        shuffle_questions: e.shuffle_questions,
        shuffle_options: e.shuffle_options,
        allow_calculator: e.allow_calculator,
        show_result: e.show_result,
        is_active: e.is_active,
        seb_password: e.seb_password,
        question_ids_json: e.question_ids,
        created_at: e.created_at,
      }));
      const { error } = await this.client.from('exams').insert(seedEx);
      this.assertNoErr(error, 'seed exams');
    }
  }

  async getSchoolConfig(): Promise<AdminConfigRow> {
    const { data, error } = await this.client.from('admin_config').select('*').eq('id', 1).maybeSingle();
    this.assertNoErr(error, 'get admin_config');
    if (data) return data as AdminConfigRow;

    const now = new Date().toISOString();
    const { data: inserted, error: insErr } = await this.client
      .from('admin_config')
      .insert({
        id: 1,
        password_hash: null,
        proctor_pin_hash: null,
        school_name: 'SD Negeri Nusantara 01',
        updated_at: now,
      })
      .select('*')
      .single();
    this.assertNoErr(insErr, 'init admin_config');
    return inserted as AdminConfigRow;
  }

  async claimAdminSetup(pwHash: string, pinHash: string, schoolName: string, now: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('admin_config')
      .update({ password_hash: pwHash, proctor_pin_hash: pinHash, school_name: schoolName, updated_at: now })
      .eq('id', 1)
      .is('password_hash', null)
      .select('id');
    this.assertNoErr(error, 'claim admin setup');
    return Array.isArray(data) && data.length > 0;
  }

  async updateSchoolSettings(schoolName: string, proctorPinHash: string | null, now: string): Promise<void> {
    const patch: Record<string, unknown> = { school_name: schoolName, updated_at: now };
    if (proctorPinHash) patch.proctor_pin_hash = proctorPinHash;
    const { error } = await this.client.from('admin_config').update(patch).eq('id', 1);
    this.assertNoErr(error, 'update settings');
  }

  async getOverviewCounts() {
    const [tch, stu, q, ex, actSess, lockSess] = await Promise.all([
      this.client.from('teachers').select('id', { count: 'exact' }).limit(1),
      this.client.from('students').select('id', { count: 'exact', head: true }),
      this.client.from('questions').select('id', { count: 'exact', head: true }),
      this.client.from('exams').select('id', { count: 'exact', head: true }).eq('is_active', true),
      this.client.from('sessions').select('id', { count: 'exact', head: true }).in('status', ['in_progress', 'locked']),
      this.client.from('sessions').select('id', { count: 'exact', head: true }).eq('status', 'locked'),
    ]);
    const totalTeachers = tch.error ? buildSeedTeachers('').length : (tch.count ?? 0);
    return {
      totalTeachers,
      totalStudents: stu.count ?? 0,
      totalQuestions: q.count ?? 0,
      activeExams: ex.count ?? 0,
      activeSessions: actSess.count ?? 0,
      lockedSessions: lockSess.count ?? 0,
    };
  }

  async getActiveExamCountsByFase(): Promise<Map<string, number>> {
    const { data, error } = await this.client.from('exams').select('fase_group').eq('is_active', true);
    this.assertNoErr(error, 'active exams by fase');
    const map = new Map<string, number>();
    for (const row of data || []) {
      map.set(row.fase_group, (map.get(row.fase_group) || 0) + 1);
    }
    return map;
  }

  async listTeachers(): Promise<{ teachers: TeacherRow[]; tableReady: boolean }> {
    const { data, error } = await this.client
      .from('teachers')
      .select('*')
      .order('class_level', { ascending: true })
      .order('name', { ascending: true });
    if (this.isMissingTeachersTable(error)) {
      return { teachers: buildSeedTeachers(new Date().toISOString()), tableReady: false };
    }
    this.assertNoErr(error, 'list teachers');
    return { teachers: (data || []) as TeacherRow[], tableReady: true };
  }

  async getTeacherById(id: string): Promise<TeacherRow | null> {
    const { data, error } = await this.client.from('teachers').select('*').eq('id', id).maybeSingle();
    if (this.isMissingTeachersTable(error)) return null;
    this.assertNoErr(error, 'get teacher');
    return (data as TeacherRow | null) ?? null;
  }

  async createTeacher(row: TeacherRow): Promise<void> {
    const { error } = await this.client.from('teachers').insert(row);
    if (this.isMissingTeachersTable(error)) {
      throw new Error('Tabel "teachers" belum dibuat di Supabase. Jalankan SQL Tabel Guru di menu Data Guru & Wali Kelas terlebih dahulu.');
    }
    this.assertNoErr(error, 'create teacher');
  }

  async importTeachers(rows: TeacherRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const { error } = await this.client.from('teachers').insert(rows);
    if (this.isMissingTeachersTable(error)) {
      throw new Error('Tabel "teachers" belum dibuat di Supabase. Jalankan SQL Tabel Guru di menu Data Guru & Wali Kelas terlebih dahulu.');
    }
    this.assertNoErr(error, 'import teachers');
    return rows.length;
  }

  async updateTeacher(
    id: string,
    data: { nip: string; name: string; role_type: string; class_level: string; subject: string }
  ): Promise<TeacherRow | null> {
    const { data: updated, error } = await this.client
      .from('teachers')
      .update(data)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (this.isMissingTeachersTable(error)) {
      throw new Error('Tabel "teachers" belum dibuat di Supabase. Jalankan SQL Tabel Guru di menu Data Guru & Wali Kelas terlebih dahulu.');
    }
    this.assertNoErr(error, 'update teacher');
    return (updated as TeacherRow | null) ?? null;
  }

  async deleteTeacher(id: string): Promise<void> {
    const { error } = await this.client.from('teachers').delete().eq('id', id);
    if (this.isMissingTeachersTable(error)) {
      throw new Error('Tabel "teachers" belum dibuat di Supabase. Jalankan SQL Tabel Guru di menu Data Guru & Wali Kelas terlebih dahulu.');
    }
    this.assertNoErr(error, 'delete teacher');
  }

  async listStudents(): Promise<StudentRow[]> {
    const { data, error } = await this.client
      .from('students')
      .select('*')
      .order('class_level', { ascending: true })
      .order('name', { ascending: true });
    this.assertNoErr(error, 'list students');
    return (data || []) as StudentRow[];
  }

  async getStudentById(id: string): Promise<StudentRow | null> {
    const { data, error } = await this.client.from('students').select('*').eq('id', id).maybeSingle();
    this.assertNoErr(error, 'get student by id');
    return (data as StudentRow | null) ?? null;
  }

  async getStudentByNisn(nisn: string): Promise<StudentRow | null> {
    const { data, error } = await this.client.from('students').select('*').eq('nisn', nisn).maybeSingle();
    this.assertNoErr(error, 'get student by nisn');
    return (data as StudentRow | null) ?? null;
  }

  async createStudent(row: StudentRow): Promise<void> {
    const { error } = await this.client.from('students').insert(row);
    this.assertNoErr(error, 'create student');
  }

  async importStudents(rows: StudentRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const { error } = await this.client.from('students').upsert(rows, { onConflict: 'nisn' });
    this.assertNoErr(error, 'import students');
    return rows.length;
  }

  async updateStudent(
    id: string,
    data: { name: string; class_level: string; fase_group: string; password_hash: string }
  ): Promise<void> {
    const { error } = await this.client.from('students').update(data).eq('id', id);
    this.assertNoErr(error, 'update student');
  }

  async updateStudentPassword(id: string, passwordHash: string): Promise<void> {
    const { error } = await this.client.from('students').update({ password_hash: passwordHash }).eq('id', id);
    this.assertNoErr(error, 'update student password');
  }

  async deleteStudent(id: string): Promise<void> {
    const { error } = await this.client.from('students').delete().eq('id', id);
    this.assertNoErr(error, 'delete student');
  }

  async listQuestions(): Promise<QuestionRow[]> {
    const { data, error } = await this.client
      .from('questions')
      .select('*')
      .order('created_at', { ascending: false });
    this.assertNoErr(error, 'list questions');
    return (data || []) as QuestionRow[];
  }

  async getQuestionById(id: string): Promise<QuestionRow | null> {
    const { data, error } = await this.client.from('questions').select('*').eq('id', id).maybeSingle();
    this.assertNoErr(error, 'get question');
    return (data as QuestionRow | null) ?? null;
  }

  async getQuestionsByIds(ids: string[]): Promise<QuestionRow[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.client.from('questions').select('*').in('id', ids);
    this.assertNoErr(error, 'get questions by ids');
    return (data || []) as QuestionRow[];
  }

  async createQuestion(row: {
    id: string;
    subject: string;
    class_level: string;
    type: string;
    prompt: string;
    image_url: string | null;
    is_rtl: boolean;
    options: unknown[];
    correct_answer: string;
    points: number;
    created_at: string;
  }): Promise<QuestionRow> {
    const { data, error } = await this.client
      .from('questions')
      .insert({
        id: row.id,
        subject: row.subject,
        class_level: row.class_level,
        type: row.type,
        prompt: row.prompt,
        image_url: row.image_url,
        is_rtl: row.is_rtl,
        options_json: row.options,
        correct_answer: row.correct_answer,
        points: row.points,
        created_at: row.created_at,
      })
      .select('*')
      .single();
    this.assertNoErr(error, 'create question');
    return data as QuestionRow;
  }

  async importQuestions(
    items: Array<{
      id: string;
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      options: unknown[];
      correct_answer: string;
      points: number;
      created_at: string;
    }>
  ): Promise<number> {
    if (items.length === 0) return 0;
    const payload = items.map((q) => ({
      id: q.id,
      subject: q.subject,
      class_level: q.class_level,
      type: q.type,
      prompt: q.prompt,
      image_url: null,
      is_rtl: false,
      options_json: q.options,
      correct_answer: q.correct_answer,
      points: q.points,
      created_at: q.created_at,
    }));
    const { error } = await this.client.from('questions').insert(payload);
    this.assertNoErr(error, 'import questions');
    return payload.length;
  }

  async updateQuestion(
    id: string,
    data: {
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      image_url: string | null;
      is_rtl: boolean;
      options: unknown[];
      correct_answer: string;
      points: number;
    }
  ): Promise<QuestionRow | null> {
    const { data: updated, error } = await this.client
      .from('questions')
      .update({
        subject: data.subject,
        class_level: data.class_level,
        type: data.type,
        prompt: data.prompt,
        image_url: data.image_url,
        is_rtl: data.is_rtl,
        options_json: data.options,
        correct_answer: data.correct_answer,
        points: data.points,
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    this.assertNoErr(error, 'update question');
    return (updated as QuestionRow | null) ?? null;
  }

  async deleteQuestion(id: string): Promise<void> {
    const { error } = await this.client.from('questions').delete().eq('id', id);
    this.assertNoErr(error, 'delete question');
  }

  async listExams(): Promise<ExamRow[]> {
    const { data, error } = await this.client.from('exams').select('*').order('created_at', { ascending: false });
    this.assertNoErr(error, 'list exams');
    return (data || []) as ExamRow[];
  }

  async listActiveExamsForStudent(classLevel: string, faseGroup: string): Promise<ExamRow[]> {
    const { data, error } = await this.client
      .from('exams')
      .select('*')
      .eq('is_active', true)
      .or(`class_level.eq."${classLevel}",fase_group.eq."${faseGroup}"`)
      .order('created_at', { ascending: false });
    this.assertNoErr(error, 'list student exams');
    return (data || []) as ExamRow[];
  }

  async getExamById(id: string): Promise<ExamRow | null> {
    const { data, error } = await this.client.from('exams').select('*').eq('id', id).maybeSingle();
    this.assertNoErr(error, 'get exam');
    return (data as ExamRow | null) ?? null;
  }

  async createExam(data: {
    id: string;
    title: string;
    subject: string;
    teacher_name: string;
    class_level: string;
    fase_group: string;
    duration_minutes: number;
    token: string;
    start_time: string;
    end_time: string;
    max_violations: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    allow_calculator: boolean;
    show_result: boolean;
    is_active: boolean;
    seb_password: string;
    question_ids: string[];
    created_at: string;
  }): Promise<ExamRow> {
    const { data: created, error } = await this.client
      .from('exams')
      .insert({
        id: data.id,
        title: data.title,
        subject: data.subject,
        teacher_name: data.teacher_name,
        class_level: data.class_level,
        fase_group: data.fase_group,
        duration_minutes: data.duration_minutes,
        token: data.token,
        start_time: data.start_time,
        end_time: data.end_time,
        max_violations: data.max_violations,
        shuffle_questions: data.shuffle_questions,
        shuffle_options: data.shuffle_options,
        allow_calculator: data.allow_calculator,
        show_result: data.show_result,
        is_active: data.is_active,
        seb_password: data.seb_password,
        question_ids_json: data.question_ids,
        created_at: data.created_at,
      })
      .select('*')
      .single();
    this.assertNoErr(error, 'create exam');
    return created as ExamRow;
  }

  async updateExam(
    id: string,
    data: {
      title: string;
      subject: string;
      teacher_name: string;
      class_level: string;
      fase_group: string;
      duration_minutes: number;
      token: string;
      start_time: string;
      end_time: string;
      max_violations: number;
      shuffle_questions: boolean;
      shuffle_options: boolean;
      allow_calculator: boolean;
      show_result: boolean;
      is_active: boolean;
      seb_password: string;
      question_ids: string[];
    }
  ): Promise<ExamRow | null> {
    const { data: updated, error } = await this.client
      .from('exams')
      .update({
        title: data.title,
        subject: data.subject,
        teacher_name: data.teacher_name,
        class_level: data.class_level,
        fase_group: data.fase_group,
        duration_minutes: data.duration_minutes,
        token: data.token,
        start_time: data.start_time,
        end_time: data.end_time,
        max_violations: data.max_violations,
        shuffle_questions: data.shuffle_questions,
        shuffle_options: data.shuffle_options,
        allow_calculator: data.allow_calculator,
        show_result: data.show_result,
        is_active: data.is_active,
        seb_password: data.seb_password,
        question_ids_json: data.question_ids,
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    this.assertNoErr(error, 'update exam');
    return (updated as ExamRow | null) ?? null;
  }

  async updateExamToken(id: string, token: string): Promise<boolean> {
    const { data, error } = await this.client.from('exams').update({ token }).eq('id', id).select('id');
    this.assertNoErr(error, 'regenerate token');
    return Array.isArray(data) && data.length > 0;
  }

  async deleteExam(id: string): Promise<void> {
    const { error } = await this.client.from('exams').delete().eq('id', id);
    this.assertNoErr(error, 'delete exam');
  }

  async listSessionsByStudent(studentId: string): Promise<SessionRow[]> {
    const { data, error } = await this.client.from('sessions').select('*').eq('student_id', studentId);
    this.assertNoErr(error, 'list student sessions');
    return (data || []) as SessionRow[];
  }

  async getSessionByExamAndStudent(examId: string, studentId: string): Promise<SessionRow | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*')
      .eq('exam_id', examId)
      .eq('student_id', studentId)
      .maybeSingle();
    this.assertNoErr(error, 'get session by exam & student');
    return (data as SessionRow | null) ?? null;
  }

  async getSessionById(sessionId: string): Promise<SessionRow | null> {
    const { data, error } = await this.client.from('sessions').select('*').eq('id', sessionId).maybeSingle();
    this.assertNoErr(error, 'get session');
    return (data as SessionRow | null) ?? null;
  }

  async getSessionByIdAndStudent(sessionId: string, studentId: string): Promise<SessionRow | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('student_id', studentId)
      .maybeSingle();
    this.assertNoErr(error, 'get session by id & student');
    return (data as SessionRow | null) ?? null;
  }

  async listSessionsWithStudentsByExam(examId: string): Promise<SessionWithStudentRow[]> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*, students!inner(nisn, name, class_level)')
      .eq('exam_id', examId)
      .order('updated_at', { ascending: false });
    this.assertNoErr(error, 'list sessions with students');

    return (data || []).map((row: any) => ({
      ...row,
      nisn: row.students.nisn,
      student_name: row.students.name,
      class_level: row.students.class_level,
    })) as SessionWithStudentRow[];
  }

  async createSession(data: {
    id: string;
    exam_id: string;
    student_id: string;
    status: string;
    started_at: string;
    ends_at: string;
    active_device_token: string;
    updated_at: string;
  }): Promise<SessionRow> {
    const { data: created, error } = await this.client
      .from('sessions')
      .insert({
        id: data.id,
        exam_id: data.exam_id,
        student_id: data.student_id,
        status: data.status,
        started_at: data.started_at,
        ends_at: data.ends_at,
        violation_count: 0,
        violations_json: [],
        answers_json: {},
        doubtful_json: [],
        essay_scores_json: {},
        active_device_token: data.active_device_token,
        updated_at: data.updated_at,
      })
      .select('*')
      .single();
    this.assertNoErr(error, 'create session');
    return created as SessionRow;
  }

  async updateSessionFields(id: string, patch: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await this.client.from('sessions').update(patch).eq('id', id).select('id');
    this.assertNoErr(error, 'update session');
    return Array.isArray(data) && data.length > 0;
  }

  async unlockLockedSession(id: string, now: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('sessions')
      .update({ status: 'in_progress', violation_count: 0, updated_at: now })
      .eq('id', id)
      .eq('status', 'locked')
      .select('id');
    this.assertNoErr(error, 'unlock session');
    return Array.isArray(data) && data.length > 0;
  }

  async saveUploadedImage(filename: string, buffer: Buffer, mimeType: string): Promise<string> {
    const { error } = await this.client.storage
      .from(this.bucketName)
      .upload(filename, buffer, { contentType: mimeType, upsert: false });
    if (!error) {
      const { data } = this.client.storage.from(this.bucketName).getPublicUrl(filename);
      return data.publicUrl;
    }
    if (process.env.VERCEL === '1') {
      throw new Error(
        `Gagal mengunggah gambar ke Supabase Storage (${error.message}). Pastikan bucket "question-images" (Public) tersedia di Supabase.`
      );
    }
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
    const targetPath = path.resolve(this.uploadsDir, filename);
    if (!targetPath.startsWith(this.uploadsDir + path.sep)) {
      throw new Error('Path file tidak diizinkan.');
    }
    fs.writeFileSync(targetPath, buffer);
    return `/api/uploads/${filename}`;
  }
}

// --- SQLite Fallback Implementation ---
class SqliteStore implements CbtStore {
  mode: 'sqlite' = 'sqlite';
  private dbPath: string;
  private db!: DatabaseType.Database;
  private uploadsDir: string;

  constructor(dbPath: string, uploadsDir: string) {
    this.dbPath = dbPath;
    this.uploadsDir = uploadsDir;
  }

  async init(): Promise<void> {
    const { default: Database } = await import('better-sqlite3');
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('busy_timeout = 5000');
    this.db.pragma('foreign_keys = ON');
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS admin_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        password_hash TEXT,
        proctor_pin_hash TEXT,
        school_name TEXT NOT NULL DEFAULT 'SD Negeri Nusantara 01',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS teachers (
        id TEXT PRIMARY KEY,
        nip TEXT NOT NULL DEFAULT '-',
        name TEXT NOT NULL,
        role_type TEXT NOT NULL DEFAULT 'Wali Kelas',
        class_level TEXT NOT NULL DEFAULT 'Kelas 5',
        subject TEXT NOT NULL DEFAULT 'Guru Kelas SD',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS students (
        id TEXT PRIMARY KEY,
        nisn TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        class_level TEXT NOT NULL,
        fase_group TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        subject TEXT NOT NULL,
        class_level TEXT NOT NULL,
        type TEXT NOT NULL,
        prompt TEXT NOT NULL,
        image_url TEXT,
        is_rtl INTEGER NOT NULL DEFAULT 0,
        options_json TEXT NOT NULL,
        correct_answer TEXT NOT NULL,
        points INTEGER NOT NULL DEFAULT 10,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exams (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        subject TEXT NOT NULL,
        teacher_name TEXT NOT NULL,
        class_level TEXT NOT NULL,
        fase_group TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        token TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        max_violations INTEGER NOT NULL DEFAULT 3,
        shuffle_questions INTEGER NOT NULL DEFAULT 1,
        shuffle_options INTEGER NOT NULL DEFAULT 1,
        allow_calculator INTEGER NOT NULL DEFAULT 0,
        show_result INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        seb_password TEXT NOT NULL DEFAULT 'ujian2026',
        question_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        exam_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        submitted_at TEXT,
        violation_count INTEGER NOT NULL DEFAULT 0,
        violations_json TEXT NOT NULL DEFAULT '[]',
        answers_json TEXT NOT NULL DEFAULT '{}',
        doubtful_json TEXT NOT NULL DEFAULT '[]',
        score REAL,
        max_score REAL,
        essay_scores_json TEXT NOT NULL DEFAULT '{}',
        active_device_token TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(exam_id, student_id),
        FOREIGN KEY(exam_id) REFERENCES exams(id) ON DELETE CASCADE,
        FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_exam ON sessions(exam_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_student ON sessions(student_id);
      CREATE INDEX IF NOT EXISTS idx_students_nisn ON students(nisn);
    `);

    await this.getSchoolConfig();

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();

    const tchCount = (this.db.prepare('SELECT COUNT(*) as c FROM teachers').get() as { c: number }).c;
    if (tchCount === 0) {
      const insertTeacher = this.db.prepare(
        'INSERT INTO teachers (id, nip, name, role_type, class_level, subject, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const txTch = this.db.transaction(() => {
        for (const t of buildSeedTeachers(nowIso)) {
          insertTeacher.run(t.id, t.nip, t.name, t.role_type, t.class_level, t.subject, t.created_at);
        }
      });
      txTch();
    }

    const stuCount = (this.db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c;
    if (stuCount === 0) {
      const insertStudent = this.db.prepare(
        'INSERT INTO students (id, nisn, name, class_level, fase_group, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      const tx = this.db.transaction(() => {
        for (const s of buildSeedStudents(nowIso)) {
          insertStudent.run(s.id, s.nisn, s.name, s.class_level, s.fase_group, s.password_hash, s.created_at);
        }
      });
      tx();
    }

    const qCount = (this.db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number }).c;
    if (qCount === 0) {
      const insertQ = this.db.prepare(
        `INSERT INTO questions (id, subject, class_level, type, prompt, image_url, is_rtl, options_json, correct_answer, points, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const txQ = this.db.transaction(() => {
        for (const q of buildSeedQuestions(nowIso)) {
          insertQ.run(
            q.id,
            q.subject,
            q.class_level,
            q.type,
            q.prompt,
            q.image_url,
            q.is_rtl ? 1 : 0,
            JSON.stringify(q.options),
            q.correct_answer,
            q.points,
            q.created_at
          );
        }
      });
      txQ();
    }

    const exCount = (this.db.prepare('SELECT COUNT(*) as c FROM exams').get() as { c: number }).c;
    if (exCount === 0) {
      const insertEx = this.db.prepare(
        `INSERT INTO exams (id, title, subject, teacher_name, class_level, fase_group, duration_minutes, token, start_time, end_time, max_violations, shuffle_questions, shuffle_options, allow_calculator, show_result, is_active, seb_password, question_ids_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const txEx = this.db.transaction(() => {
        for (const e of buildSeedExams(nowDate)) {
          insertEx.run(
            e.id,
            e.title,
            e.subject,
            e.teacher_name,
            e.class_level,
            e.fase_group,
            e.duration_minutes,
            e.token,
            e.start_time,
            e.end_time,
            e.max_violations,
            e.shuffle_questions ? 1 : 0,
            e.shuffle_options ? 1 : 0,
            e.allow_calculator ? 1 : 0,
            e.show_result ? 1 : 0,
            e.is_active ? 1 : 0,
            e.seb_password,
            JSON.stringify(e.question_ids),
            e.created_at
          );
        }
      });
      txEx();
    }
  }

  async getSchoolConfig(): Promise<AdminConfigRow> {
    let row = this.db.prepare('SELECT * FROM admin_config WHERE id = 1').get() as AdminConfigRow | undefined;
    if (!row) {
      const now = new Date().toISOString();
      this.db
        .prepare(
          'INSERT INTO admin_config (id, password_hash, proctor_pin_hash, school_name, updated_at) VALUES (1, NULL, NULL, ?, ?)'
        )
        .run('SD Negeri Nusantara 01', now);
      row = this.db.prepare('SELECT * FROM admin_config WHERE id = 1').get() as AdminConfigRow;
    }
    return row;
  }

  async claimAdminSetup(pwHash: string, pinHash: string, schoolName: string, now: string): Promise<boolean> {
    const info = this.db
      .prepare(
        'UPDATE admin_config SET password_hash = ?, proctor_pin_hash = ?, school_name = ?, updated_at = ? WHERE id = 1 AND password_hash IS NULL'
      )
      .run(pwHash, pinHash, schoolName, now);
    return info.changes > 0;
  }

  async updateSchoolSettings(schoolName: string, proctorPinHash: string | null, now: string): Promise<void> {
    if (proctorPinHash) {
      this.db
        .prepare('UPDATE admin_config SET school_name = ?, proctor_pin_hash = ?, updated_at = ? WHERE id = 1')
        .run(schoolName, proctorPinHash, now);
    } else {
      this.db.prepare('UPDATE admin_config SET school_name = ?, updated_at = ? WHERE id = 1').run(schoolName, now);
    }
  }

  async getOverviewCounts() {
    return {
      totalTeachers: (this.db.prepare('SELECT COUNT(*) as c FROM teachers').get() as { c: number }).c,
      totalStudents: (this.db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number }).c,
      totalQuestions: (this.db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number }).c,
      activeExams: (this.db.prepare('SELECT COUNT(*) as c FROM exams WHERE is_active = 1').get() as { c: number }).c,
      activeSessions: (
        this.db.prepare("SELECT COUNT(*) as c FROM sessions WHERE status IN ('in_progress', 'locked')").get() as {
          c: number;
        }
      ).c,
      lockedSessions: (
        this.db.prepare("SELECT COUNT(*) as c FROM sessions WHERE status = 'locked'").get() as { c: number }
      ).c,
    };
  }

  async getActiveExamCountsByFase(): Promise<Map<string, number>> {
    const rows = this.db.prepare('SELECT fase_group FROM exams WHERE is_active = 1').all() as Array<{
      fase_group: string;
    }>;
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.fase_group, (map.get(r.fase_group) || 0) + 1);
    }
    return map;
  }

  async listTeachers(): Promise<{ teachers: TeacherRow[]; tableReady: boolean }> {
    const rows = this.db.prepare('SELECT * FROM teachers ORDER BY class_level, name').all() as TeacherRow[];
    return { teachers: rows, tableReady: true };
  }

  async getTeacherById(id: string): Promise<TeacherRow | null> {
    return (this.db.prepare('SELECT * FROM teachers WHERE id = ?').get(id) as TeacherRow | undefined) ?? null;
  }

  async createTeacher(row: TeacherRow): Promise<void> {
    this.db
      .prepare(
        'INSERT INTO teachers (id, nip, name, role_type, class_level, subject, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(row.id, row.nip, row.name, row.role_type, row.class_level, row.subject, row.created_at);
  }

  async importTeachers(rows: TeacherRow[]): Promise<number> {
    const insert = this.db.prepare(
      'INSERT INTO teachers (id, nip, name, role_type, class_level, subject, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const tx = this.db.transaction(() => {
      for (const t of rows) {
        insert.run(t.id, t.nip, t.name, t.role_type, t.class_level, t.subject, t.created_at);
      }
    });
    tx();
    return rows.length;
  }

  async updateTeacher(
    id: string,
    data: { nip: string; name: string; role_type: string; class_level: string; subject: string }
  ): Promise<TeacherRow | null> {
    this.db
      .prepare('UPDATE teachers SET nip = ?, name = ?, role_type = ?, class_level = ?, subject = ? WHERE id = ?')
      .run(data.nip, data.name, data.role_type, data.class_level, data.subject, id);
    return (this.db.prepare('SELECT * FROM teachers WHERE id = ?').get(id) as TeacherRow | undefined) ?? null;
  }

  async deleteTeacher(id: string): Promise<void> {
    this.db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
  }

  async listStudents(): Promise<StudentRow[]> {
    return this.db.prepare('SELECT * FROM students ORDER BY class_level, name').all() as StudentRow[];
  }

  async getStudentById(id: string): Promise<StudentRow | null> {
    return (this.db.prepare('SELECT * FROM students WHERE id = ?').get(id) as StudentRow | undefined) ?? null;
  }

  async getStudentByNisn(nisn: string): Promise<StudentRow | null> {
    return (this.db.prepare('SELECT * FROM students WHERE nisn = ?').get(nisn) as StudentRow | undefined) ?? null;
  }

  async createStudent(row: StudentRow): Promise<void> {
    this.db
      .prepare(
        'INSERT INTO students (id, nisn, name, class_level, fase_group, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(row.id, row.nisn, row.name, row.class_level, row.fase_group, row.password_hash, row.created_at);
  }

  async importStudents(rows: StudentRow[]): Promise<number> {
    const upsert = this.db.prepare(
      `INSERT INTO students (id, nisn, name, class_level, fase_group, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(nisn) DO UPDATE SET name = excluded.name, class_level = excluded.class_level, fase_group = excluded.fase_group`
    );
    const tx = this.db.transaction(() => {
      for (const r of rows) {
        upsert.run(r.id, r.nisn, r.name, r.class_level, r.fase_group, r.password_hash, r.created_at);
      }
    });
    tx();
    return rows.length;
  }

  async updateStudent(
    id: string,
    data: { name: string; class_level: string; fase_group: string; password_hash: string }
  ): Promise<void> {
    this.db
      .prepare('UPDATE students SET name = ?, class_level = ?, fase_group = ?, password_hash = ? WHERE id = ?')
      .run(data.name, data.class_level, data.fase_group, data.password_hash, id);
  }

  async updateStudentPassword(id: string, passwordHash: string): Promise<void> {
    this.db.prepare('UPDATE students SET password_hash = ? WHERE id = ?').run(passwordHash, id);
  }

  async deleteStudent(id: string): Promise<void> {
    this.db.prepare('DELETE FROM students WHERE id = ?').run(id);
  }

  async listQuestions(): Promise<QuestionRow[]> {
    return this.db.prepare('SELECT * FROM questions ORDER BY created_at DESC').all() as QuestionRow[];
  }

  async getQuestionById(id: string): Promise<QuestionRow | null> {
    return (this.db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as QuestionRow | undefined) ?? null;
  }

  async getQuestionsByIds(ids: string[]): Promise<QuestionRow[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.db.prepare(`SELECT * FROM questions WHERE id IN (${placeholders})`).all(...ids) as QuestionRow[];
  }

  async createQuestion(row: {
    id: string;
    subject: string;
    class_level: string;
    type: string;
    prompt: string;
    image_url: string | null;
    is_rtl: boolean;
    options: unknown[];
    correct_answer: string;
    points: number;
    created_at: string;
  }): Promise<QuestionRow> {
    this.db
      .prepare(
        `INSERT INTO questions (id, subject, class_level, type, prompt, image_url, is_rtl, options_json, correct_answer, points, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.subject,
        row.class_level,
        row.type,
        row.prompt,
        row.image_url,
        row.is_rtl ? 1 : 0,
        JSON.stringify(row.options),
        row.correct_answer,
        row.points,
        row.created_at
      );
    return this.db.prepare('SELECT * FROM questions WHERE id = ?').get(row.id) as QuestionRow;
  }

  async importQuestions(
    items: Array<{
      id: string;
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      options: unknown[];
      correct_answer: string;
      points: number;
      created_at: string;
    }>
  ): Promise<number> {
    const insert = this.db.prepare(
      `INSERT INTO questions (id, subject, class_level, type, prompt, image_url, is_rtl, options_json, correct_answer, points, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, 0, ?, ?, ?, ?)`
    );
    const tx = this.db.transaction(() => {
      for (const q of items) {
        insert.run(
          q.id,
          q.subject,
          q.class_level,
          q.type,
          q.prompt,
          JSON.stringify(q.options),
          q.correct_answer,
          q.points,
          q.created_at
        );
      }
    });
    tx();
    return items.length;
  }

  async updateQuestion(
    id: string,
    data: {
      subject: string;
      class_level: string;
      type: string;
      prompt: string;
      image_url: string | null;
      is_rtl: boolean;
      options: unknown[];
      correct_answer: string;
      points: number;
    }
  ): Promise<QuestionRow | null> {
    this.db
      .prepare(
        `UPDATE questions SET subject = ?, class_level = ?, type = ?, prompt = ?, image_url = ?, is_rtl = ?, options_json = ?, correct_answer = ?, points = ?
         WHERE id = ?`
      )
      .run(
        data.subject,
        data.class_level,
        data.type,
        data.prompt,
        data.image_url,
        data.is_rtl ? 1 : 0,
        JSON.stringify(data.options),
        data.correct_answer,
        data.points,
        id
      );
    return (this.db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as QuestionRow | undefined) ?? null;
  }

  async deleteQuestion(id: string): Promise<void> {
    this.db.prepare('DELETE FROM questions WHERE id = ?').run(id);
  }

  async listExams(): Promise<ExamRow[]> {
    return this.db.prepare('SELECT * FROM exams ORDER BY created_at DESC').all() as ExamRow[];
  }

  async listActiveExamsForStudent(classLevel: string, faseGroup: string): Promise<ExamRow[]> {
    return this.db
      .prepare('SELECT * FROM exams WHERE is_active = 1 AND (class_level = ? OR fase_group = ?) ORDER BY created_at DESC')
      .all(classLevel, faseGroup) as ExamRow[];
  }

  async getExamById(id: string): Promise<ExamRow | null> {
    return (this.db.prepare('SELECT * FROM exams WHERE id = ?').get(id) as ExamRow | undefined) ?? null;
  }

  async createExam(data: {
    id: string;
    title: string;
    subject: string;
    teacher_name: string;
    class_level: string;
    fase_group: string;
    duration_minutes: number;
    token: string;
    start_time: string;
    end_time: string;
    max_violations: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    allow_calculator: boolean;
    show_result: boolean;
    is_active: boolean;
    seb_password: string;
    question_ids: string[];
    created_at: string;
  }): Promise<ExamRow> {
    this.db
      .prepare(
        `INSERT INTO exams (id, title, subject, teacher_name, class_level, fase_group, duration_minutes, token, start_time, end_time, max_violations, shuffle_questions, shuffle_options, allow_calculator, show_result, is_active, seb_password, question_ids_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.id,
        data.title,
        data.subject,
        data.teacher_name,
        data.class_level,
        data.fase_group,
        data.duration_minutes,
        data.token,
        data.start_time,
        data.end_time,
        data.max_violations,
        data.shuffle_questions ? 1 : 0,
        data.shuffle_options ? 1 : 0,
        data.allow_calculator ? 1 : 0,
        data.show_result ? 1 : 0,
        data.is_active ? 1 : 0,
        data.seb_password,
        JSON.stringify(data.question_ids),
        data.created_at
      );
    return this.db.prepare('SELECT * FROM exams WHERE id = ?').get(data.id) as ExamRow;
  }

  async updateExam(
    id: string,
    data: {
      title: string;
      subject: string;
      teacher_name: string;
      class_level: string;
      fase_group: string;
      duration_minutes: number;
      token: string;
      start_time: string;
      end_time: string;
      max_violations: number;
      shuffle_questions: boolean;
      shuffle_options: boolean;
      allow_calculator: boolean;
      show_result: boolean;
      is_active: boolean;
      seb_password: string;
      question_ids: string[];
    }
  ): Promise<ExamRow | null> {
    this.db
      .prepare(
        `UPDATE exams SET title = ?, subject = ?, teacher_name = ?, class_level = ?, fase_group = ?, duration_minutes = ?, token = ?, start_time = ?, end_time = ?, max_violations = ?, shuffle_questions = ?, shuffle_options = ?, allow_calculator = ?, show_result = ?, is_active = ?, seb_password = ?, question_ids_json = ?
         WHERE id = ?`
      )
      .run(
        data.title,
        data.subject,
        data.teacher_name,
        data.class_level,
        data.fase_group,
        data.duration_minutes,
        data.token,
        data.start_time,
        data.end_time,
        data.max_violations,
        data.shuffle_questions ? 1 : 0,
        data.shuffle_options ? 1 : 0,
        data.allow_calculator ? 1 : 0,
        data.show_result ? 1 : 0,
        data.is_active ? 1 : 0,
        data.seb_password,
        JSON.stringify(data.question_ids),
        id
      );
    return (this.db.prepare('SELECT * FROM exams WHERE id = ?').get(id) as ExamRow | undefined) ?? null;
  }

  async updateExamToken(id: string, token: string): Promise<boolean> {
    const info = this.db.prepare('UPDATE exams SET token = ? WHERE id = ?').run(token, id);
    return info.changes > 0;
  }

  async deleteExam(id: string): Promise<void> {
    this.db.prepare('DELETE FROM exams WHERE id = ?').run(id);
  }

  async listSessionsByStudent(studentId: string): Promise<SessionRow[]> {
    return this.db.prepare('SELECT * FROM sessions WHERE student_id = ?').all(studentId) as SessionRow[];
  }

  async getSessionByExamAndStudent(examId: string, studentId: string): Promise<SessionRow | null> {
    return (
      (this.db.prepare('SELECT * FROM sessions WHERE exam_id = ? AND student_id = ?').get(examId, studentId) as
        | SessionRow
        | undefined) ?? null
    );
  }

  async getSessionById(sessionId: string): Promise<SessionRow | null> {
    return (this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as SessionRow | undefined) ?? null;
  }

  async getSessionByIdAndStudent(sessionId: string, studentId: string): Promise<SessionRow | null> {
    return (
      (this.db.prepare('SELECT * FROM sessions WHERE id = ? AND student_id = ?').get(sessionId, studentId) as
        | SessionRow
        | undefined) ?? null
    );
  }

  async listSessionsWithStudentsByExam(examId: string): Promise<SessionWithStudentRow[]> {
    return this.db
      .prepare(
        `SELECT s.*, st.nisn, st.name as student_name, st.class_level
         FROM sessions s
         JOIN students st ON st.id = s.student_id
         WHERE s.exam_id = ?
         ORDER BY s.updated_at DESC`
      )
      .all(examId) as SessionWithStudentRow[];
  }

  async createSession(data: {
    id: string;
    exam_id: string;
    student_id: string;
    status: string;
    started_at: string;
    ends_at: string;
    active_device_token: string;
    updated_at: string;
  }): Promise<SessionRow> {
    this.db
      .prepare(
        `INSERT INTO sessions (id, exam_id, student_id, status, started_at, ends_at, violation_count, violations_json, answers_json, doubtful_json, essay_scores_json, active_device_token, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, '[]', '{}', '[]', '{}', ?, ?)`
      )
      .run(
        data.id,
        data.exam_id,
        data.student_id,
        data.status,
        data.started_at,
        data.ends_at,
        data.active_device_token,
        data.updated_at
      );
    return this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(data.id) as SessionRow;
  }

  async updateSessionFields(id: string, patch: Record<string, unknown>): Promise<boolean> {
    const allowed = new Set([
      'status',
      'submitted_at',
      'violation_count',
      'violations_json',
      'answers_json',
      'doubtful_json',
      'score',
      'max_score',
      'essay_scores_json',
      'active_device_token',
      'updated_at',
    ]);
    const entries = Object.entries(patch).filter(([k]) => allowed.has(k));
    if (entries.length === 0) return false;
    const setSql = entries.map(([k]) => `${k} = ?`).join(', ');
    const values = entries.map(([, v]) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : v));
    const info = this.db.prepare(`UPDATE sessions SET ${setSql} WHERE id = ?`).run(...values, id);
    return info.changes > 0;
  }

  async unlockLockedSession(id: string, now: string): Promise<boolean> {
    const info = this.db
      .prepare("UPDATE sessions SET status = 'in_progress', violation_count = 0, updated_at = ? WHERE id = ? AND status = 'locked'")
      .run(now, id);
    return info.changes > 0;
  }

  async saveUploadedImage(filename: string, buffer: Buffer): Promise<string> {
    const targetPath = path.resolve(this.uploadsDir, filename);
    if (!targetPath.startsWith(this.uploadsDir + path.sep)) {
      throw new Error('Path file tidak diizinkan.');
    }
    fs.writeFileSync(targetPath, buffer);
    return `/api/uploads/${filename}`;
  }
}

export function createCbtStore(dbPath: string, uploadsDir: string): CbtStore {
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const rawKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (rawUrl && rawKey && !rawUrl.includes('MY_SUPABASE')) {
    const normalizedUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
    return new SupabaseStore(normalizedUrl, rawKey, uploadsDir);
  }
  return new SqliteStore(dbPath, uploadsDir);
}
