import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import {
  createCbtStore,
  hashPassword,
  mapClassToFase,
  parseJsonField,
  verifyPassword,
  type ExamRow,
  type QuestionRow,
  type TeacherRow,
} from './server-store.ts';

dotenv.config();

const IS_VERCEL = process.env.VERCEL === '1';
const ROOT_DIR = process.cwd();
const DB_PATH = IS_VERCEL ? path.join(os.tmpdir(), 'cbt_sd.db') : path.resolve(ROOT_DIR, 'cbt_sd.db');
const UPLOADS_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'cbt_uploads') : path.resolve(ROOT_DIR, 'uploads');

// Ephemeral fallback signing key when CBT_SESSION_SECRET env is not set
const SESSION_SECRET = process.env.CBT_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const store = createCbtStore(DB_PATH, UPLOADS_DIR);

let initPromise: Promise<void> | null = null;
export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = store.init().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

// --- Helpers ---
function safeCompareText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

interface TokenPayload {
  sub: string;
  role: 'student' | 'admin';
  exp: number;
}

function signToken(payload: TokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeCompareText(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || !parsed.sub || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  const nextRand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generateExamToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

async function isAdminSetupNeeded(): Promise<boolean> {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return false;
  }
  const cfg = await store.getSchoolConfig();
  return !cfg.password_hash;
}

async function computeSessionScore(
  examQuestionIds: string[],
  answers: Record<string, string>,
  essayScores: Record<string, number>
) {
  if (examQuestionIds.length === 0) {
    return { score: 0, maxScore: 0, correctCount: 0 };
  }
  const rows = await store.getQuestionsByIds(examQuestionIds);

  let score = 0;
  let maxScore = 0;
  let correctCount = 0;

  for (const q of rows) {
    const pts = Number(q.points) || 0;
    maxScore += pts;
    if (q.type === 'essay') {
      const manual = Number(essayScores[q.id] ?? 0);
      const bounded = Math.max(0, Math.min(pts, manual));
      score += bounded;
      if (bounded >= pts * 0.7) correctCount += 1;
    } else if (q.type === 'complex_multiple_choice') {
      const expectedSet = new Set(
        (q.correct_answer || '')
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      );
      const chosenSet = new Set(
        (answers[q.id] || '')
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      );
      if (
        expectedSet.size > 0 &&
        chosenSet.size === expectedSet.size &&
        [...expectedSet].every((k) => chosenSet.has(k))
      ) {
        score += pts;
        correctCount += 1;
      }
    } else if (q.type === 'matching') {
      const opts = parseJsonField<Array<{ key: string; text: string; matchText?: string }>>(q.options_json, []);
      const pairs = opts.filter((o) => o.key && typeof o.matchText === 'string' && o.matchText.trim() !== '');
      let chosenMap: Record<string, string> = {};
      try {
        const parsed = JSON.parse(answers[q.id] || '{}');
        if (parsed && typeof parsed === 'object') {
          chosenMap = parsed as Record<string, string>;
        }
      } catch {
        chosenMap = {};
      }
      if (pairs.length > 0) {
        let matched = 0;
        for (const p of pairs) {
          if (typeof chosenMap[p.key] === 'string' && chosenMap[p.key].trim() === p.matchText!.trim()) {
            matched += 1;
          }
        }
        if (matched > 0) {
          score += Math.round((matched / pairs.length) * pts * 10) / 10;
          if (matched === pairs.length) {
            correctCount += 1;
          }
        }
      }
    } else {
      const chosen = (answers[q.id] || '').trim().toUpperCase();
      const expected = (q.correct_answer || '').trim().toUpperCase();
      if (chosen && chosen === expected) {
        score += pts;
        correctCount += 1;
      }
    }
  }
  return { score, maxScore, correctCount };
}

function formatTeacherRow(row: TeacherRow) {
  return {
    id: row.id,
    nip: row.nip || '-',
    name: row.name,
    roleType: row.role_type,
    classLevel: row.class_level,
    subject: row.subject,
    createdAt: row.created_at,
  };
}

function findHomeroomTeacher(teachers: TeacherRow[], classLevel: string): string | undefined {
  const exact = teachers.find(
    (t) =>
      t.class_level === classLevel &&
      (t.role_type === 'Wali Kelas' || t.role_type === 'Guru Kelas & Mapel')
  );
  if (exact) return exact.name;
  const anyClass = teachers.find((t) => t.class_level === classLevel);
  return anyClass?.name;
}

interface FormattedQuestionOption {
  key: string;
  text: string;
  imageUrl?: string | null;
  matchText?: string;
}

interface FormattedQuestion {
  id: string;
  subject: string;
  classLevel: string;
  type: string;
  prompt: string;
  imageUrl: string | null;
  isRtl: boolean;
  options: FormattedQuestionOption[];
  matchOptions?: Array<{ key: string; text: string }>;
  correctAnswer?: string;
  points: number;
  createdAt: string;
}

function formatQuestionRow(row: QuestionRow, includeAnswer: boolean): FormattedQuestion {
  const rawOptions = parseJsonField<FormattedQuestionOption[]>(row.options_json, []);
  if (!includeAnswer && row.type === 'matching') {
    const leftOptions: FormattedQuestionOption[] = rawOptions.map((o) => ({
      key: o.key,
      text: o.text,
      imageUrl: o.imageUrl ?? null,
    }));
    const seenRight = new Set<string>();
    const matchOptions: Array<{ key: string; text: string }> = [];
    for (const o of rawOptions) {
      const mText = typeof o.matchText === 'string' ? o.matchText.trim() : '';
      if (mText && !seenRight.has(mText)) {
        seenRight.add(mText);
        matchOptions.push({ key: mText, text: mText });
      }
    }
    return {
      id: row.id,
      subject: row.subject,
      classLevel: row.class_level,
      type: row.type,
      prompt: row.prompt,
      imageUrl: row.image_url,
      isRtl: Boolean(row.is_rtl),
      options: leftOptions,
      matchOptions: seededShuffle(matchOptions, `${row.id}:match`),
      points: row.points,
      createdAt: row.created_at,
    };
  }
  return {
    id: row.id,
    subject: row.subject,
    classLevel: row.class_level,
    type: row.type,
    prompt: row.prompt,
    imageUrl: row.image_url,
    isRtl: Boolean(row.is_rtl),
    options: rawOptions,
    ...(includeAnswer ? { correctAnswer: row.correct_answer } : {}),
    points: row.points,
    createdAt: row.created_at,
  };
}

function formatExamRow(row: ExamRow, includeSecrets: boolean) {
  const questionIds = parseJsonField<string[]>(row.question_ids_json, []);
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    teacherName: row.teacher_name,
    classLevel: row.class_level,
    faseGroup: row.fase_group,
    durationMinutes: row.duration_minutes,
    ...(includeSecrets ? { token: row.token, sebPassword: row.seb_password } : {}),
    startTime: row.start_time,
    endTime: row.end_time,
    maxViolations: row.max_violations,
    shuffleQuestions: Boolean(row.shuffle_questions),
    shuffleOptions: Boolean(row.shuffle_options),
    allowCalculator: Boolean(row.allow_calculator),
    showResult: Boolean(row.show_result),
    isActive: Boolean(row.is_active),
    questionIds,
    questionCount: questionIds.length,
    createdAt: row.created_at,
  };
}

// --- Auth Middleware ---
interface AuthedRequest extends Request {
  auth?: TokenPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah kedaluwarsa atau tidak valid. Silakan login ulang.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Akses ditolak. Khusus Admin / Guru Proktor.' });
      return;
    }
    next();
  });
}

function requireStudent(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.auth?.role !== 'student') {
      res.status(403).json({ error: 'Akses ditolak. Khusus Peserta Ujian.' });
      return;
    }
    next();
  });
}

function asyncRoute(fn: (req: AuthedRequest, res: Response) => Promise<void>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

// --- Express App ---
export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    storageMode: store.mode,
    platform: IS_VERCEL ? 'vercel' : 'node',
    time: new Date().toISOString(),
  });
});

// Public portal info (for Page 1 Landing)
app.get(
  '/api/public/portal-info',
  asyncRoute(async (_req, res) => {
    const cfg = await store.getSchoolConfig();
    const countByFase = await store.getActiveExamCountsByFase();
    const needsAdminSetup = await isAdminSetupNeeded();

    res.json({
      schoolName: cfg.school_name,
      needsAdminSetup,
      storageMode: store.mode,
      faseSummary: [
        {
          faseGroup: 'Kelas 1-2 (Fase A)',
          label: 'Kelas 1 & 2 (Fase A)',
          description: 'Ujian & Kuis Literasi, Numerasi Dasar, dan Pendidikan Pancasila',
          activeExamCount: countByFase.get('Kelas 1-2 (Fase A)') || 0,
        },
        {
          faseGroup: 'Kelas 3-4 (Fase B)',
          label: 'Kelas 3 & 4 (Fase B)',
          description: 'Asesmen Matematika, IPAS, Bahasa Indonesia, dan PAI',
          activeExamCount: countByFase.get('Kelas 3-4 (Fase B)') || 0,
        },
        {
          faseGroup: 'Kelas 5-6 (Fase C)',
          label: 'Kelas 5 & 6 (Fase C)',
          description: 'Asesmen Sumatif, Persiapan Ujian Sekolah SD, dan Numerasi',
          activeExamCount: countByFase.get('Kelas 5-6 (Fase C)') || 0,
        },
      ],
    });
  })
);

// Download .seb config file (matching PDF Page 2 flow, adapted for SD)
app.get(
  '/api/public/seb-config',
  asyncRoute(async (req, res) => {
    const fase = typeof req.query.fase === 'string' ? req.query.fase : 'Sekolah Dasar';
    const examId = typeof req.query.examId === 'string' ? req.query.examId : '';
    const cfg = await store.getSchoolConfig();
    const forwardedProto = req.get('x-forwarded-proto') || req.protocol;
    const forwardedHost = req.get('x-forwarded-host') || req.get('host');
    const baseUrl =
      process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
        ? process.env.APP_URL
        : forwardedHost
        ? `${forwardedProto}://${forwardedHost}`
        : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : 'http://localhost:3000';

    let allowCalc = 'false';
    let quitPasswordHash = '';
    if (examId) {
      const exam = await store.getExamById(examId);
      if (exam) {
        allowCalc = exam.allow_calculator ? 'true' : 'false';
        quitPasswordHash = crypto
          .createHash('sha256')
          .update(exam.seb_password || 'ujian2026')
          .digest('hex');
      }
    }
    if (!quitPasswordHash) {
      quitPasswordHash = crypto.createHash('sha256').update('ujian2026').digest('hex');
    }

    const safeSlug = fase
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const sebXml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>originatorVersion</key>
  <string>SEB_Win_3.8.0</string>
  <key>startURL</key>
  <string>${baseUrl}</string>
  <key>sendBrowserExamKey</key>
  <true/>
  <key>allowQuit</key>
  <true/>
  <key>hashedQuitPassword</key>
  <string>${quitPasswordHash}</string>
  <key>showTaskBar</key>
  <true/>
  <key>showReloadButton</key>
  <true/>
  <key>showTime</key>
  <true/>
  <key>enableRightMouse</key>
  <false/>
  <key>allowSwitchToApplications</key>
  <false/>
  <key>allowScreenSharing</key>
  <false/>
  <key>additionalApps</key>
  <array/>
  <key>sebConfigPurpose</key>
  <integer>0</integer>
  <key>examSessionName</key>
  <string>${cfg.school_name} - ${fase}</string>
  <key>allowCalculator</key>
  <${allowCalc}/>
</dict>
</plist>`;

    res.setHeader('Content-Type', 'application/seb');
    res.setHeader('Content-Disposition', `attachment; filename="cbt_sd_${safeSlug || 'ujian'}.seb"`);
    res.send(sebXml);
  })
);

// --- Auth Routes ---
app.post(
  '/api/auth/admin/setup',
  asyncRoute(async (req, res) => {
    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
      res.status(409).json({ error: 'Password admin sudah dikonfigurasi melalui environment server.' });
      return;
    }
    const cfg = await store.getSchoolConfig();
    if (cfg.password_hash) {
      res.status(409).json({ error: 'Akun admin sudah diaktifkan sebelumnya. Silakan login.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const schoolName =
      typeof req.body?.schoolName === 'string' && req.body.schoolName.trim().length >= 3
        ? req.body.schoolName.trim().slice(0, 120)
        : cfg.school_name;
    const proctorPin =
      typeof req.body?.proctorPin === 'string' && req.body.proctorPin.trim().length >= 4
        ? req.body.proctorPin.trim()
        : password;

    if (password.length < 6) {
      res.status(400).json({ error: 'Password Admin minimal 6 karakter.' });
      return;
    }

    const claimed = await store.claimAdminSetup(
      hashPassword(password),
      hashPassword(proctorPin),
      schoolName,
      new Date().toISOString()
    );
    if (!claimed) {
      res.status(409).json({ error: 'Akun admin sudah diaktifkan.' });
      return;
    }

    const token = signToken({
      sub: 'admin-1',
      role: 'admin',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.json({
      token,
      role: 'admin',
      adminName: 'Admin & Proktor Sekolah',
      schoolName,
    });
  })
);

app.post(
  '/api/auth/admin/login',
  asyncRoute(async (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password admin wajib diisi.' });
      return;
    }
    const cfg = await store.getSchoolConfig();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    let valid = false;
    if (envPasscode && envPasscode.length > 0) {
      valid = safeCompareText(password, envPasscode);
    } else if (cfg.password_hash) {
      valid = verifyPassword(password, cfg.password_hash);
    } else {
      res.status(400).json({ error: 'Akun admin belum diaktifkan. Silakan buat password admin terlebih dahulu.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Password Admin salah. Silakan periksa kembali.' });
      return;
    }

    const token = signToken({
      sub: 'admin-1',
      role: 'admin',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.json({
      token,
      role: 'admin',
      adminName: 'Admin & Proktor Sekolah',
      schoolName: cfg.school_name,
    });
  })
);

app.post(
  '/api/auth/student/login',
  asyncRoute(async (req, res) => {
    const rawNisn = typeof req.body?.nisn === 'string' ? req.body.nisn.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const nisn = rawNisn.includes('@') ? rawNisn.split('@')[0].trim() : rawNisn;

    if (!nisn || !password) {
      res.status(400).json({ error: 'NISN / Username dan Password wajib diisi.' });
      return;
    }

    const student = await store.getStudentByNisn(nisn);
    if (!student || !verifyPassword(password, student.password_hash)) {
      res.status(401).json({ error: 'NISN atau Password salah. Hubungi Guru / Proktor kelasmu jika lupa.' });
      return;
    }

    const cfg = await store.getSchoolConfig();
    const { teachers } = await store.listTeachers();
    const homeroomTeacher = findHomeroomTeacher(teachers, student.class_level);
    const token = signToken({
      sub: student.id,
      role: 'student',
      exp: Date.now() + 8 * 60 * 60 * 1000,
    });

    res.json({
      token,
      role: 'student',
      schoolName: cfg.school_name,
      student: {
        id: student.id,
        nisn: student.nisn,
        name: student.name,
        classLevel: student.class_level,
        faseGroup: student.fase_group,
        schoolName: cfg.school_name,
        homeroomTeacher,
        createdAt: student.created_at,
      },
    });
  })
);

app.post(
  '/api/auth/student/change-password',
  requireStudent,
  asyncRoute(async (req, res) => {
    const oldPassword = typeof req.body?.oldPassword === 'string' ? req.body.oldPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    if (newPassword.length < 4) {
      res.status(400).json({ error: 'Password baru minimal 4 karakter.' });
      return;
    }

    const student = await store.getStudentById(req.auth!.sub);
    if (!student || !verifyPassword(oldPassword, student.password_hash)) {
      res.status(400).json({ error: 'Password lama tidak sesuai.' });
      return;
    }

    await store.updateStudentPassword(student.id, hashPassword(newPassword));
    res.json({ success: true, message: 'Password berhasil diperbarui.' });
  })
);

app.post(
  '/api/auth/verify-proctor-pin',
  requireAuth,
  asyncRoute(async (req, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin) {
      res.status(400).json({ error: 'PIN Proktor wajib diisi.' });
      return;
    }
    const cfg = await store.getSchoolConfig();
    const envPass = process.env.ADMIN_PASSCODE?.trim();

    let ok = false;
    if (cfg.proctor_pin_hash && verifyPassword(pin, cfg.proctor_pin_hash)) {
      ok = true;
    } else if (cfg.password_hash && verifyPassword(pin, cfg.password_hash)) {
      ok = true;
    } else if (envPass && safeCompareText(pin, envPass)) {
      ok = true;
    }

    if (!ok) {
      res.status(401).json({ error: 'PIN Proktor / Pengawas tidak sesuai.' });
      return;
    }
    res.json({ verified: true });
  })
);

// --- Student Exam Endpoints ---
app.get(
  '/api/student/exams',
  requireStudent,
  asyncRoute(async (req, res) => {
    const student = await store.getStudentById(req.auth!.sub);
    if (!student) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    const exams = await store.listActiveExamsForStudent(student.class_level, student.fase_group);
    const sessions = await store.listSessionsByStudent(student.id);
    const sessionByExam = new Map(sessions.map((s) => [s.exam_id, s]));

    const result = exams.map((e) => {
      const formatted = formatExamRow(e, false);
      const sess = sessionByExam.get(e.id);
      let answeredCount = 0;
      if (sess) {
        const ans = parseJsonField<Record<string, string>>(sess.answers_json, {});
        answeredCount = Object.values(ans).filter((v) => typeof v === 'string' && v.trim() !== '').length;
      }
      return {
        ...formatted,
        sessionId: sess ? sess.id : null,
        sessionStatus: sess ? sess.status : 'not_started',
        answeredCount,
        score: sess && formatted.showResult ? sess.score : null,
        maxScore: sess && formatted.showResult ? sess.max_score : null,
        submittedAt: sess ? sess.submitted_at : null,
      };
    });

    res.json({ exams: result });
  })
);

app.post(
  '/api/student/exams/:examId/start',
  requireStudent,
  asyncRoute(async (req, res) => {
    const examId = String(req.params.examId);
    const inputToken = typeof req.body?.token === 'string' ? req.body.token.trim().toUpperCase() : '';
    const studentId = req.auth!.sub;

    const examRow = await store.getExamById(examId);
    if (!examRow || !examRow.is_active) {
      res.status(404).json({ error: 'Ujian tidak ditemukan atau belum dibuka.' });
      return;
    }

    const nowMs = Date.now();
    const startMs = Date.parse(examRow.start_time);
    const endMs = Date.parse(examRow.end_time);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      res.status(403).json({ error: 'Waktu ujian belum dimulai.' });
      return;
    }
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      res.status(403).json({ error: 'Batas waktu ujian ini sudah berakhir.' });
      return;
    }

    let sessionRow = await store.getSessionByExamAndStudent(examId, studentId);
    if (sessionRow && sessionRow.status === 'submitted') {
      res.status(403).json({ error: 'Kamu sudah mengumpulkan ujian ini.' });
      return;
    }
    if (sessionRow && sessionRow.status === 'locked') {
      res.status(423).json({
        error: 'Sesi ujian kamu sedang terkunci karena melewati batas peringatan. Hubungi Guru / Proktor untuk membuka kunci.',
        locked: true,
      });
      return;
    }

    if (!safeCompareText(inputToken, String(examRow.token || '').trim().toUpperCase())) {
      res.status(400).json({ error: 'Token ujian tidak sesuai. Mintalah token terbaru kepada Guru / Proktor.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const deviceToken = crypto.randomBytes(16).toString('hex');

    if (!sessionRow) {
      const endsAt = new Date(nowMs + Number(examRow.duration_minutes) * 60 * 1000).toISOString();
      sessionRow = await store.createSession({
        id: `sess-${crypto.randomUUID()}`,
        exam_id: examId,
        student_id: studentId,
        status: 'in_progress',
        started_at: nowIso,
        ends_at: endsAt,
        active_device_token: deviceToken,
        updated_at: nowIso,
      });
    } else {
      await store.updateSessionFields(sessionRow.id, { active_device_token: deviceToken, updated_at: nowIso });
      sessionRow.active_device_token = deviceToken;
    }

    const questionIds = parseJsonField<string[]>(examRow.question_ids_json, []);
    let orderedQuestions: ReturnType<typeof formatQuestionRow>[] = [];
    if (questionIds.length > 0) {
      const qRows = await store.getQuestionsByIds(questionIds);
      const byId = new Map(qRows.map((q) => [q.id, formatQuestionRow(q, false)]));
      orderedQuestions = questionIds.map((id) => byId.get(id)).filter(Boolean) as ReturnType<
        typeof formatQuestionRow
      >[];

      if (examRow.shuffle_questions) {
        orderedQuestions = seededShuffle(orderedQuestions, `${studentId}:${examId}:q`);
      }
      orderedQuestions = orderedQuestions.map((q) => {
        let next = q;
        if (
          examRow.shuffle_options &&
          (q.type === 'multiple_choice' || q.type === 'complex_multiple_choice') &&
          Array.isArray(q.options) &&
          q.options.length > 1
        ) {
          next = {
            ...next,
            options: seededShuffle(q.options, `${studentId}:${examId}:${q.id}:opt`),
          };
        }
        if (q.type === 'matching' && 'matchOptions' in q && Array.isArray(q.matchOptions) && q.matchOptions.length > 1) {
          next = {
            ...next,
            matchOptions: seededShuffle(q.matchOptions, `${studentId}:${examId}:${q.id}:match`),
          };
        }
        return next;
      });
    }

    res.json({
      exam: formatExamRow(examRow, false),
      questions: orderedQuestions,
      session: {
        id: sessionRow.id,
        examId: sessionRow.exam_id,
        studentId: sessionRow.student_id,
        status: sessionRow.status,
        startedAt: sessionRow.started_at,
        endsAt: sessionRow.ends_at,
        submittedAt: sessionRow.submitted_at,
        violationCount: sessionRow.violation_count,
        violations: parseJsonField(sessionRow.violations_json, []),
        answers: parseJsonField(sessionRow.answers_json, {}),
        doubtfulIds: parseJsonField(sessionRow.doubtful_json, []),
        score: sessionRow.score,
        maxScore: sessionRow.max_score,
        essayScores: parseJsonField(sessionRow.essay_scores_json, {}),
        activeDeviceToken: sessionRow.active_device_token,
      },
    });
  })
);

app.post(
  '/api/student/sessions/:sessionId/sync',
  requireStudent,
  asyncRoute(async (req, res) => {
    const sessionId = String(req.params.sessionId);
    const studentId = req.auth!.sub;
    const deviceToken = typeof req.body?.deviceToken === 'string' ? req.body.deviceToken : '';

    const sess = await store.getSessionByIdAndStudent(sessionId, studentId);
    if (!sess) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (sess.status === 'submitted') {
      res.status(409).json({ error: 'Ujian sudah dikumpulkan.', status: 'submitted' });
      return;
    }
    if (sess.status === 'locked') {
      res.status(423).json({ error: 'Sesi terkunci oleh sistem pengawas.', status: 'locked' });
      return;
    }
    if (!safeCompareText(deviceToken, sess.active_device_token)) {
      res.status(409).json({
        error: 'Sesi ujian aktif di perangkat lain. Hanya satu perangkat yang diperbolehkan.',
        deviceConflict: true,
      });
      return;
    }

    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const doubtfulIds = Array.isArray(req.body?.doubtfulIds)
      ? req.body.doubtfulIds.filter((x: unknown) => typeof x === 'string')
      : [];
    const nowIso = new Date().toISOString();

    await store.updateSessionFields(sessionId, {
      answers_json: answers,
      doubtful_json: doubtfulIds,
      updated_at: nowIso,
    });

    res.json({ ok: true, syncedAt: nowIso });
  })
);

app.post(
  '/api/student/sessions/:sessionId/violation',
  requireStudent,
  asyncRoute(async (req, res) => {
    const sessionId = String(req.params.sessionId);
    const studentId = req.auth!.sub;
    const type = typeof req.body?.type === 'string' ? req.body.type.slice(0, 50) : 'tab_switch';
    const message =
      typeof req.body?.message === 'string' ? req.body.message.slice(0, 200) : 'Meninggalkan jendela ujian';

    const sess = await store.getSessionByIdAndStudent(sessionId, studentId);
    if (!sess) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    if (sess.status === 'submitted') {
      res.json({ status: 'submitted', violationCount: sess.violation_count });
      return;
    }

    const exam = await store.getExamById(sess.exam_id);
    const maxViolations = exam?.max_violations ?? 3;
    const violations = parseJsonField<unknown[]>(sess.violations_json, []);
    violations.push({ type, message, timestamp: new Date().toISOString() });
    const newCount = sess.violation_count + 1;
    const newStatus = newCount >= maxViolations ? 'locked' : sess.status;

    await store.updateSessionFields(sessionId, {
      violation_count: newCount,
      violations_json: violations,
      status: newStatus,
      updated_at: new Date().toISOString(),
    });

    res.json({
      violationCount: newCount,
      maxViolations,
      status: newStatus,
      locked: newStatus === 'locked',
    });
  })
);

app.post(
  '/api/student/sessions/:sessionId/submit',
  requireStudent,
  asyncRoute(async (req, res) => {
    const sessionId = String(req.params.sessionId);
    const studentId = req.auth!.sub;

    const sess = await store.getSessionByIdAndStudent(sessionId, studentId);
    if (!sess) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    const exam = await store.getExamById(sess.exam_id);
    if (!exam) {
      res.status(404).json({ error: 'Data ujian tidak ditemukan.' });
      return;
    }

    if (sess.status === 'submitted') {
      res.json({
        submitted: true,
        showResult: Boolean(exam.show_result),
        score: exam.show_result ? sess.score : null,
        maxScore: exam.show_result ? sess.max_score : null,
      });
      return;
    }

    const finalAnswers =
      req.body?.answers && typeof req.body.answers === 'object'
        ? req.body.answers
        : parseJsonField<Record<string, string>>(sess.answers_json, {});
    const essayScores = parseJsonField<Record<string, number>>(sess.essay_scores_json, {});
    const questionIds = parseJsonField<string[]>(exam.question_ids_json, []);

    const { score, maxScore, correctCount } = await computeSessionScore(questionIds, finalAnswers, essayScores);
    const nowIso = new Date().toISOString();

    await store.updateSessionFields(sessionId, {
      status: 'submitted',
      answers_json: finalAnswers,
      submitted_at: nowIso,
      score,
      max_score: maxScore,
      updated_at: nowIso,
    });

    res.json({
      submitted: true,
      showResult: Boolean(exam.show_result),
      score: exam.show_result ? score : null,
      maxScore: exam.show_result ? maxScore : null,
      correctCount: exam.show_result ? correctCount : null,
      totalQuestions: questionIds.length,
      submittedAt: nowIso,
    });
  })
);

app.get(
  '/api/student/sessions/:sessionId/result',
  requireStudent,
  asyncRoute(async (req, res) => {
    const sessionId = String(req.params.sessionId);
    const studentId = req.auth!.sub;

    const sess = await store.getSessionByIdAndStudent(sessionId, studentId);
    if (!sess || sess.status !== 'submitted') {
      res.status(404).json({ error: 'Hasil ujian belum tersedia.' });
      return;
    }

    const exam = await store.getExamById(sess.exam_id);
    const student = await store.getStudentById(studentId);
    const cfg = await store.getSchoolConfig();
    if (!exam || !student) {
      res.status(404).json({ error: 'Data ujian atau siswa tidak ditemukan.' });
      return;
    }

    const questionIds = parseJsonField<string[]>(exam.question_ids_json, []);
    const answers = parseJsonField<Record<string, string>>(sess.answers_json, {});
    const essayScores = parseJsonField<Record<string, number>>(sess.essay_scores_json, {});
    const { score, maxScore, correctCount } = await computeSessionScore(questionIds, answers, essayScores);
    const answeredCount = Object.values(answers).filter((v) => typeof v === 'string' && v.trim() !== '').length;
    const { teachers } = await store.listTeachers();
    const homeroomTeacher = findHomeroomTeacher(teachers, student.class_level);

    res.json({
      sessionId: sess.id,
      examTitle: exam.title,
      subject: exam.subject,
      teacherName: exam.teacher_name,
      homeroomTeacher,
      studentName: student.name,
      nisn: student.nisn,
      classLevel: student.class_level,
      schoolName: cfg.school_name,
      startedAt: sess.started_at,
      submittedAt: sess.submitted_at,
      totalQuestions: questionIds.length,
      answeredCount,
      correctCount: exam.show_result ? correctCount : 0,
      score: exam.show_result ? score : 0,
      maxScore: exam.show_result ? maxScore : 0,
      percentage: exam.show_result && maxScore > 0 ? Math.round((score / maxScore) * 100) : 0,
      showResult: Boolean(exam.show_result),
    });
  })
);

// --- Admin / Proktor Endpoints ---
app.get(
  '/api/admin/overview',
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const counts = await store.getOverviewCounts();
    const cfg = await store.getSchoolConfig();
    res.json({
      schoolName: cfg.school_name,
      storageMode: store.mode,
      ...counts,
    });
  })
);

app.put(
  '/api/admin/settings',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const cfg = await store.getSchoolConfig();
    const schoolName =
      typeof req.body?.schoolName === 'string' && req.body.schoolName.trim().length >= 3
        ? req.body.schoolName.trim().slice(0, 120)
        : cfg.school_name;
    const newProctorPin = typeof req.body?.proctorPin === 'string' ? req.body.proctorPin.trim() : '';

    await store.updateSchoolSettings(
      schoolName,
      newProctorPin.length >= 4 ? hashPassword(newProctorPin) : null,
      new Date().toISOString()
    );

    res.json({ schoolName, updated: true });
  })
);

// Teachers & Wali Kelas CRUD
app.get(
  '/api/admin/teachers',
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const { teachers, tableReady } = await store.listTeachers();
    res.json({
      teachers: teachers.map(formatTeacherRow),
      tableReady,
    });
  })
);

app.post(
  '/api/admin/teachers',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const nip = typeof req.body?.nip === 'string' && req.body.nip.trim() ? req.body.nip.trim() : '-';
    const roleType =
      req.body?.roleType === 'Guru Mapel' || req.body?.roleType === 'Guru Kelas & Mapel'
        ? req.body.roleType
        : 'Wali Kelas';
    const classLevel = typeof req.body?.classLevel === 'string' && req.body.classLevel.trim() ? req.body.classLevel.trim() : 'Kelas 5';
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim() ? req.body.subject.trim() : 'Guru Kelas SD';

    if (!name) {
      res.status(400).json({ error: 'Nama lengkap Guru / Wali Kelas wajib diisi.' });
      return;
    }

    const row: TeacherRow = {
      id: `tch-${crypto.randomUUID()}`,
      nip,
      name,
      role_type: roleType,
      class_level: classLevel,
      subject,
      created_at: new Date().toISOString(),
    };
    await store.createTeacher(row);
    res.status(201).json({ teacher: formatTeacherRow(row) });
  })
);

app.post(
  '/api/admin/teachers/import',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rows = Array.isArray(req.body?.teachers) ? req.body.teachers : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Daftar guru kosong.' });
      return;
    }
    const now = new Date().toISOString();
    const prepared: TeacherRow[] = [];
    for (const r of rows) {
      const name = typeof r?.name === 'string' ? r.name.trim() : '';
      if (!name) continue;
      const nip = typeof r?.nip === 'string' && r.nip.trim() ? r.nip.trim() : '-';
      const roleType =
        r?.roleType === 'Guru Mapel' || r?.roleType === 'Guru Kelas & Mapel' ? r.roleType : 'Wali Kelas';
      const classLevel = typeof r?.classLevel === 'string' && r.classLevel.trim() ? r.classLevel.trim() : 'Kelas 5';
      const subject = typeof r?.subject === 'string' && r.subject.trim() ? r.subject.trim() : 'Guru Kelas SD';
      prepared.push({
        id: `tch-${crypto.randomUUID()}`,
        nip,
        name,
        role_type: roleType,
        class_level: classLevel,
        subject,
        created_at: now,
      });
    }
    if (prepared.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris guru yang valid untuk diimpor.' });
      return;
    }
    const imported = await store.importTeachers(prepared);
    res.json({ imported });
  })
);

app.put(
  '/api/admin/teachers/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);
    const existing = await store.getTeacherById(id);
    if (!existing) {
      res.status(404).json({ error: 'Data guru tidak ditemukan.' });
      return;
    }

    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : existing.name;
    const nip = typeof req.body?.nip === 'string' ? req.body.nip.trim() || '-' : existing.nip;
    const roleType =
      req.body?.roleType === 'Wali Kelas' ||
      req.body?.roleType === 'Guru Mapel' ||
      req.body?.roleType === 'Guru Kelas & Mapel'
        ? req.body.roleType
        : existing.role_type;
    const classLevel =
      typeof req.body?.classLevel === 'string' && req.body.classLevel.trim()
        ? req.body.classLevel.trim()
        : existing.class_level;
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim() ? req.body.subject.trim() : existing.subject;

    const updated = await store.updateTeacher(id, {
      nip,
      name,
      role_type: roleType,
      class_level: classLevel,
      subject,
    });
    res.json({ teacher: updated ? formatTeacherRow(updated) : null });
  })
);

app.delete(
  '/api/admin/teachers/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    await store.deleteTeacher(String(req.params.id));
    res.json({ deleted: true });
  })
);

// Students CRUD
app.get(
  '/api/admin/students',
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const cfg = await store.getSchoolConfig();
    const [rows, teacherRes] = await Promise.all([store.listStudents(), store.listTeachers()]);
    res.json({
      students: rows.map((r) => ({
        id: r.id,
        nisn: r.nisn,
        name: r.name,
        classLevel: r.class_level,
        faseGroup: r.fase_group,
        schoolName: cfg.school_name,
        homeroomTeacher: findHomeroomTeacher(teacherRes.teachers, r.class_level),
        createdAt: r.created_at,
      })),
    });
  })
);

app.post(
  '/api/admin/students',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const nisn = typeof req.body?.nisn === 'string' ? req.body.nisn.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const classLevel = typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : 'Kelas 5';
    const password = typeof req.body?.password === 'string' && req.body.password.trim() ? req.body.password.trim() : nisn;

    if (!nisn || !name) {
      res.status(400).json({ error: 'NISN dan Nama Lengkap siswa wajib diisi.' });
      return;
    }

    const existing = await store.getStudentByNisn(nisn);
    if (existing) {
      res.status(409).json({ error: `NISN ${nisn} sudah terdaftar.` });
      return;
    }

    const id = `stu-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const faseGroup = mapClassToFase(classLevel);
    await store.createStudent({
      id,
      nisn,
      name,
      class_level: classLevel,
      fase_group: faseGroup,
      password_hash: hashPassword(password),
      created_at: now,
    });

    res.status(201).json({ id, nisn, name, classLevel, faseGroup, createdAt: now });
  })
);

app.post(
  '/api/admin/students/import',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const rows = Array.isArray(req.body?.students) ? req.body.students : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'Daftar siswa kosong.' });
      return;
    }
    const now = new Date().toISOString();
    const prepared = [];
    for (const r of rows) {
      const nisn = typeof r?.nisn === 'string' ? r.nisn.trim() : '';
      const name = typeof r?.name === 'string' ? r.name.trim() : '';
      const classLevel = typeof r?.classLevel === 'string' && r.classLevel.trim() ? r.classLevel.trim() : 'Kelas 5';
      const password = typeof r?.password === 'string' && r.password.trim() ? r.password.trim() : nisn;
      if (!nisn || !name) continue;
      prepared.push({
        id: `stu-${crypto.randomUUID()}`,
        nisn,
        name,
        class_level: classLevel,
        fase_group: mapClassToFase(classLevel),
        password_hash: hashPassword(password),
        created_at: now,
      });
    }
    const imported = await store.importStudents(prepared);
    res.json({ imported });
  })
);

app.put(
  '/api/admin/students/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);
    const existing = await store.getStudentById(id);
    if (!existing) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const classLevel = typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    const nextName = name || existing.name;
    const nextClass = classLevel || existing.class_level;
    const nextFase = mapClassToFase(nextClass);
    const nextHash = password.length >= 4 ? hashPassword(password) : existing.password_hash;

    await store.updateStudent(id, {
      name: nextName,
      class_level: nextClass,
      fase_group: nextFase,
      password_hash: nextHash,
    });
    res.json({ id, name: nextName, classLevel: nextClass, faseGroup: nextFase });
  })
);

app.delete(
  '/api/admin/students/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    await store.deleteStudent(String(req.params.id));
    res.json({ deleted: true });
  })
);

// Questions CRUD
app.get(
  '/api/admin/questions',
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const rows = await store.listQuestions();
    res.json({ questions: rows.map((r) => formatQuestionRow(r, true)) });
  })
);

app.post(
  '/api/admin/questions',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Matematika';
    const classLevel = typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : 'Kelas 5';
    const type = typeof req.body?.type === 'string' ? req.body.type : 'multiple_choice';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const imageUrl =
      typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim() ? req.body.imageUrl.trim() : null;
    const isRtl = Boolean(req.body?.isRtl);
    const options = Array.isArray(req.body?.options) ? req.body.options : [];
    const correctAnswer = typeof req.body?.correctAnswer === 'string' ? req.body.correctAnswer.trim() : 'A';
    const points = Math.max(1, Math.min(100, Number(req.body?.points) || 10));

    if (!prompt) {
      res.status(400).json({ error: 'Teks soal tidak boleh kosong.' });
      return;
    }

    const created = await store.createQuestion({
      id: `q-${crypto.randomUUID()}`,
      subject,
      class_level: classLevel,
      type,
      prompt,
      image_url: imageUrl,
      is_rtl: isRtl,
      options,
      correct_answer: correctAnswer,
      points,
      created_at: new Date().toISOString(),
    });
    res.status(201).json({ question: formatQuestionRow(created, true) });
  })
);

app.post(
  '/api/admin/questions/import',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const items = Array.isArray(req.body?.questions) ? req.body.questions : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Tidak ada data soal yang diimpor.' });
      return;
    }
    const now = new Date().toISOString();
    const prepared = [];
    for (const q of items) {
      const prompt = typeof q?.prompt === 'string' ? q.prompt.trim() : '';
      if (!prompt) continue;
      const allowedTypes = new Set([
        'multiple_choice',
        'complex_multiple_choice',
        'matching',
        'true_false',
        'essay',
      ]);
      const qType = typeof q?.type === 'string' && allowedTypes.has(q.type) ? q.type : 'multiple_choice';
      prepared.push({
        id: `q-${crypto.randomUUID()}`,
        subject: typeof q?.subject === 'string' && q.subject.trim() ? q.subject.trim() : 'Matematika',
        class_level: typeof q?.classLevel === 'string' && q.classLevel.trim() ? q.classLevel.trim() : 'Kelas 5',
        type: qType,
        prompt,
        options: Array.isArray(q?.options) ? q.options : [],
        correct_answer:
          typeof q?.correctAnswer === 'string' && q.correctAnswer.trim()
            ? qType === 'matching'
              ? q.correctAnswer.trim()
              : q.correctAnswer.trim().toUpperCase()
            : 'A',
        points: Math.max(1, Math.min(100, Number(q?.points) || 10)),
        created_at: now,
      });
    }
    const imported = await store.importQuestions(prepared);
    res.json({ imported });
  })
);

app.put(
  '/api/admin/questions/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);
    const existing = await store.getQuestionById(id);
    if (!existing) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }

    const updated = await store.updateQuestion(id, {
      subject: typeof req.body?.subject === 'string' ? req.body.subject.trim() : existing.subject,
      class_level: typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : existing.class_level,
      type: typeof req.body?.type === 'string' ? req.body.type : existing.type,
      prompt: typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : existing.prompt,
      image_url: req.body?.imageUrl === undefined ? existing.image_url : req.body.imageUrl || null,
      is_rtl: req.body?.isRtl === undefined ? Boolean(existing.is_rtl) : Boolean(req.body.isRtl),
      options: Array.isArray(req.body?.options) ? req.body.options : parseJsonField(existing.options_json, []),
      correct_answer:
        typeof req.body?.correctAnswer === 'string' ? req.body.correctAnswer.trim() : existing.correct_answer,
      points: req.body?.points ? Math.max(1, Math.min(100, Number(req.body.points))) : existing.points,
    });

    res.json({ question: updated ? formatQuestionRow(updated, true) : null });
  })
);

app.delete(
  '/api/admin/questions/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    await store.deleteQuestion(String(req.params.id));
    res.json({ deleted: true });
  })
);

// Exams CRUD
app.get(
  '/api/admin/exams',
  requireAdmin,
  asyncRoute(async (_req, res) => {
    const rows = await store.listExams();
    res.json({ exams: rows.map((r) => formatExamRow(r, true)) });
  })
);

app.post(
  '/api/admin/exams',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'Judul ujian wajib diisi.' });
      return;
    }
    const classLevel = typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : 'Kelas 5';
    const created = await store.createExam({
      id: `exam-${crypto.randomUUID()}`,
      title,
      subject: typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Matematika',
      teacher_name: typeof req.body?.teacherName === 'string' ? req.body.teacherName.trim() : 'Guru Kelas',
      class_level: classLevel,
      fase_group: mapClassToFase(classLevel),
      duration_minutes: Math.max(5, Math.min(240, Number(req.body?.durationMinutes) || 45)),
      token:
        typeof req.body?.token === 'string' && req.body.token.trim().length >= 4
          ? req.body.token.trim().toUpperCase().slice(0, 8)
          : generateExamToken(),
      start_time:
        typeof req.body?.startTime === 'string' && req.body.startTime ? req.body.startTime : new Date().toISOString(),
      end_time:
        typeof req.body?.endTime === 'string' && req.body.endTime
          ? req.body.endTime
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      max_violations: Math.max(1, Math.min(20, Number(req.body?.maxViolations) || 3)),
      shuffle_questions: Boolean(req.body?.shuffleQuestions),
      shuffle_options: Boolean(req.body?.shuffleOptions),
      allow_calculator: Boolean(req.body?.allowCalculator),
      show_result: req.body?.showResult !== false,
      is_active: req.body?.isActive !== false,
      seb_password:
        typeof req.body?.sebPassword === 'string' && req.body.sebPassword.trim()
          ? req.body.sebPassword.trim()
          : 'ujian2026',
      question_ids: Array.isArray(req.body?.questionIds)
        ? req.body.questionIds.filter((x: unknown) => typeof x === 'string')
        : [],
      created_at: new Date().toISOString(),
    });

    res.status(201).json({ exam: formatExamRow(created, true) });
  })
);

app.put(
  '/api/admin/exams/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const id = String(req.params.id);
    const existing = await store.getExamById(id);
    if (!existing) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    const classLevel = typeof req.body?.classLevel === 'string' ? req.body.classLevel.trim() : existing.class_level;
    const updated = await store.updateExam(id, {
      title: typeof req.body?.title === 'string' ? req.body.title.trim() : existing.title,
      subject: typeof req.body?.subject === 'string' ? req.body.subject.trim() : existing.subject,
      teacher_name: typeof req.body?.teacherName === 'string' ? req.body.teacherName.trim() : existing.teacher_name,
      class_level: classLevel,
      fase_group: mapClassToFase(classLevel),
      duration_minutes: req.body?.durationMinutes
        ? Math.max(5, Math.min(240, Number(req.body.durationMinutes)))
        : existing.duration_minutes,
      token:
        typeof req.body?.token === 'string' && req.body.token.trim()
          ? req.body.token.trim().toUpperCase().slice(0, 8)
          : existing.token,
      start_time: typeof req.body?.startTime === 'string' ? req.body.startTime : existing.start_time,
      end_time: typeof req.body?.endTime === 'string' ? req.body.endTime : existing.end_time,
      max_violations: req.body?.maxViolations
        ? Math.max(1, Math.min(20, Number(req.body.maxViolations)))
        : existing.max_violations,
      shuffle_questions:
        req.body?.shuffleQuestions === undefined ? Boolean(existing.shuffle_questions) : Boolean(req.body.shuffleQuestions),
      shuffle_options:
        req.body?.shuffleOptions === undefined ? Boolean(existing.shuffle_options) : Boolean(req.body.shuffleOptions),
      allow_calculator:
        req.body?.allowCalculator === undefined ? Boolean(existing.allow_calculator) : Boolean(req.body.allowCalculator),
      show_result: req.body?.showResult === undefined ? Boolean(existing.show_result) : Boolean(req.body.showResult),
      is_active: req.body?.isActive === undefined ? Boolean(existing.is_active) : Boolean(req.body.isActive),
      seb_password:
        typeof req.body?.sebPassword === 'string' && req.body.sebPassword.trim()
          ? req.body.sebPassword.trim()
          : existing.seb_password,
      question_ids: Array.isArray(req.body?.questionIds)
        ? req.body.questionIds
        : parseJsonField<string[]>(existing.question_ids_json, []),
    });

    res.json({ exam: updated ? formatExamRow(updated, true) : null });
  })
);

app.post(
  '/api/admin/exams/:id/regenerate-token',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const newToken = generateExamToken();
    const ok = await store.updateExamToken(String(req.params.id), newToken);
    if (!ok) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    res.json({ token: newToken });
  })
);

app.delete(
  '/api/admin/exams/:id',
  requireAdmin,
  asyncRoute(async (req, res) => {
    await store.deleteExam(String(req.params.id));
    res.json({ deleted: true });
  })
);

// Live Monitoring & Proctor Actions
app.get(
  '/api/admin/exams/:id/monitoring',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const examId = String(req.params.id);
    const exam = await store.getExamById(examId);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    const totalQuestions = parseJsonField<string[]>(exam.question_ids_json, []).length;
    const rows = await store.listSessionsWithStudentsByExam(examId);

    const entries = rows.map((r) => {
      const answers = parseJsonField<Record<string, string>>(r.answers_json, {});
      const answeredCount = Object.values(answers).filter((v) => typeof v === 'string' && v.trim() !== '').length;
      return {
        sessionId: r.id,
        studentId: r.student_id,
        nisn: r.nisn,
        studentName: r.student_name,
        classLevel: r.class_level,
        status: r.status,
        answeredCount,
        totalQuestions,
        violationCount: r.violation_count,
        violations: parseJsonField(r.violations_json, []),
        score: r.score,
        maxScore: r.max_score,
        startedAt: r.started_at,
        submittedAt: r.submitted_at,
        updatedAt: r.updated_at,
      };
    });

    res.json({ entries });
  })
);

app.post(
  '/api/admin/sessions/:sessionId/unlock',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const unlocked = await store.unlockLockedSession(String(req.params.sessionId), new Date().toISOString());
    if (!unlocked) {
      res.status(404).json({ error: 'Sesi terkunci tidak ditemukan.' });
      return;
    }
    res.json({ unlocked: true });
  })
);

app.post(
  '/api/admin/sessions/:sessionId/reset-device',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const newToken = crypto.randomBytes(16).toString('hex');
    const ok = await store.updateSessionFields(String(req.params.sessionId), {
      active_device_token: newToken,
      updated_at: new Date().toISOString(),
    });
    if (!ok) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    res.json({ reset: true });
  })
);

app.post(
  '/api/admin/sessions/:sessionId/force-submit',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const sess = await store.getSessionById(String(req.params.sessionId));
    if (!sess) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    const exam = await store.getExamById(sess.exam_id);
    const questionIds = parseJsonField<string[]>(exam?.question_ids_json, []);
    const answers = parseJsonField<Record<string, string>>(sess.answers_json, {});
    const essayScores = parseJsonField<Record<string, number>>(sess.essay_scores_json, {});
    const { score, maxScore } = await computeSessionScore(questionIds, answers, essayScores);
    const nowIso = new Date().toISOString();

    await store.updateSessionFields(sess.id, {
      status: 'submitted',
      submitted_at: nowIso,
      score,
      max_score: maxScore,
      updated_at: nowIso,
    });

    res.json({ submitted: true, score, maxScore });
  })
);

app.get(
  '/api/admin/exams/:id/results',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const exam = await store.getExamById(String(req.params.id));
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    const questionIds = parseJsonField<string[]>(exam.question_ids_json, []);
    let questions: ReturnType<typeof formatQuestionRow>[] = [];
    if (questionIds.length > 0) {
      const qRows = await store.getQuestionsByIds(questionIds);
      const byId = new Map(qRows.map((q) => [q.id, formatQuestionRow(q, true)]));
      questions = questionIds.map((id) => byId.get(id)).filter(Boolean) as ReturnType<typeof formatQuestionRow>[];
    }

    const sessions = await store.listSessionsWithStudentsByExam(exam.id);
    const rows = sessions.map((s) => ({
      sessionId: s.id,
      studentId: s.student_id,
      nisn: s.nisn,
      studentName: s.student_name,
      classLevel: s.class_level,
      status: s.status,
      violationCount: s.violation_count,
      score: s.score,
      maxScore: s.max_score,
      answers: parseJsonField(s.answers_json, {}),
      essayScores: parseJsonField(s.essay_scores_json, {}),
      startedAt: s.started_at,
      submittedAt: s.submitted_at,
    }));

    res.json({ exam: formatExamRow(exam, true), questions, results: rows });
  })
);

app.post(
  '/api/admin/sessions/:sessionId/grade-essay',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const sess = await store.getSessionById(String(req.params.sessionId));
    if (!sess) {
      res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      return;
    }
    const exam = await store.getExamById(sess.exam_id);
    const questionIds = parseJsonField<string[]>(exam?.question_ids_json, []);
    const answers = parseJsonField<Record<string, string>>(sess.answers_json, {});
    const essayScores = req.body?.essayScores && typeof req.body.essayScores === 'object' ? req.body.essayScores : {};

    const { score, maxScore } = await computeSessionScore(questionIds, answers, essayScores);
    await store.updateSessionFields(sess.id, {
      essay_scores_json: essayScores,
      score,
      max_score: maxScore,
      updated_at: new Date().toISOString(),
    });

    res.json({ score, maxScore, essayScores });
  })
);

// Secure Image Upload Endpoint
app.post(
  '/api/uploads',
  requireAdmin,
  asyncRoute(async (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Format gambar harus PNG, JPEG, atau WebP yang valid.' });
      return;
    }
    const mimeType = `image/${match[1]}`;
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length > 900 * 1024) {
      res.status(413).json({ error: 'Ukuran gambar maksimal 900 KB setelah kompresi.' });
      return;
    }

    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp =
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    if ((ext === 'png' && !isPng) || (ext === 'jpg' && !isJpg) || (ext === 'webp' && !isWebp)) {
      res.status(400).json({ error: 'Isi file gambar tidak valid.' });
      return;
    }

    const filename = `${crypto.randomUUID()}.${ext}`;
    const url = await store.saveUploadedImage(filename, buffer, mimeType);
    res.status(201).json({ url });
  })
);

app.get('/api/uploads/:filename', (req, res) => {
  const rawName = String(req.params.filename);
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(rawName)) {
    res.status(400).json({ error: 'Nama file tidak valid.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, rawName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Gambar tidak ditemukan.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API Error:', err);
  const msg = err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
  res.status(500).json({ error: msg });
});
