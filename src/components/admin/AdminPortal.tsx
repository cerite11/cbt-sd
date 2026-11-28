import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  LayoutDashboard,
  LockOpen,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  ClassLevel,
  Exam,
  MonitoringEntry,
  Question,
  StudentProfile,
} from '../../types/cbt';
import { apiFetch } from '../../utils/api';
import { downloadCsv, parseCsv } from '../../utils/csv';
import { MathRenderer } from '../MathRenderer';
import { SafeImage } from '../SafeImage';
import { QuestionEditorModal } from './QuestionEditorModal';

interface AdminPortalProps {
  auth: AuthSession;
  onSchoolNameChange: (name: string) => void;
  onLogout: () => void;
}

type AdminSection = 'overview' | 'monitoring' | 'questions' | 'exams' | 'students' | 'results' | 'settings';

const CLASS_LEVELS: ClassLevel[] = ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'];

export function AdminPortal({ auth, onSchoolNameChange, onLogout }: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [overview, setOverview] = useState({
    schoolName: auth.schoolName,
    storageMode: 'sqlite' as 'supabase' | 'sqlite',
    totalStudents: 0,
    totalQuestions: 0,
    activeExams: 0,
    activeSessions: 0,
    lockedSessions: 0,
  });

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Monitoring state
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [monitoringEntries, setMonitoringEntries] = useState<MonitoringEntry[]>([]);

  // Results state
  const [resultExamId, setResultExamId] = useState<string>('');
  const [examResults, setExamResults] = useState<{ exam: Exam; questions: Question[]; results: any[] } | null>(null);
  const [gradingRow, setGradingRow] = useState<any | null>(null);
  const [essayScoresDraft, setEssayScoresDraft] = useState<Record<string, number>>({});

  // Student Modal
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [stuForm, setStuForm] = useState({ nisn: '', name: '', classLevel: 'Kelas 5' as ClassLevel, password: '' });

  // Question Editor Modal
  const [editingQuestion, setEditingQuestion] = useState<Question | null | undefined>(undefined);
  const [qFilterClass, setQFilterClass] = useState<string>('ALL');

  // Exam Modal
  const [showExamModal, setShowExamModal] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [examForm, setExamForm] = useState({
    title: '',
    subject: 'Matematika',
    teacherName: 'Guru Kelas SD',
    classLevel: 'Kelas 5' as ClassLevel,
    durationMinutes: 45,
    maxViolations: 3,
    shuffleQuestions: true,
    shuffleOptions: true,
    allowCalculator: false,
    showResult: true,
    isActive: true,
    sebPassword: 'ujian2026',
    questionIds: [] as string[],
  });

  // Settings form
  const [settingsSchoolName, setSettingsSchoolName] = useState(auth.schoolName);
  const [settingsProctorPin, setSettingsProctorPin] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  };

  const loadAllBase = useCallback(async () => {
    try {
      const [ov, stu, qs, ex] = await Promise.all([
        apiFetch<typeof overview>('/api/admin/overview', { token: auth.token }),
        apiFetch<{ students: StudentProfile[] }>('/api/admin/students', { token: auth.token }),
        apiFetch<{ questions: Question[] }>('/api/admin/questions', { token: auth.token }),
        apiFetch<{ exams: Exam[] }>('/api/admin/exams', { token: auth.token }),
      ]);
      setOverview(ov);
      setSettingsSchoolName(ov.schoolName);
      setStudents(stu.students);
      setQuestions(qs.questions);
      setExams(ex.exams);
      if (ex.exams.length > 0) {
        setSelectedExamId((prev) => prev || ex.exams[0].id);
        setResultExamId((prev) => prev || ex.exams[0].id);
      }
    } catch {
      // ignore initial error
    }
  }, [auth.token]);

  useEffect(() => {
    loadAllBase();
  }, [loadAllBase]);

  // Live monitoring auto-refresh every 4 seconds when on monitoring tab
  const loadMonitoring = useCallback(async () => {
    if (!selectedExamId) return;
    try {
      const res = await apiFetch<{ entries: MonitoringEntry[] }>(
        `/api/admin/exams/${selectedExamId}/monitoring`,
        { token: auth.token }
      );
      setMonitoringEntries(res.entries);
    } catch {
      // ignore
    }
  }, [auth.token, selectedExamId]);

  useEffect(() => {
    if (section !== 'monitoring' || !selectedExamId) return;
    loadMonitoring();
    const id = setInterval(loadMonitoring, 4000);
    return () => clearInterval(id);
  }, [section, selectedExamId, loadMonitoring]);

  const loadExamResults = useCallback(async () => {
    if (!resultExamId) return;
    try {
      const res = await apiFetch<{ exam: Exam; questions: Question[]; results: any[] }>(
        `/api/admin/exams/${resultExamId}/results`,
        { token: auth.token }
      );
      setExamResults(res);
    } catch {
      // ignore
    }
  }, [auth.token, resultExamId]);

  useEffect(() => {
    if (section === 'results' && resultExamId) {
      loadExamResults();
    }
  }, [section, resultExamId, loadExamResults]);

  // --- Handlers ---
  const handleAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/students', {
        method: 'POST',
        token: auth.token,
        body: stuForm,
      });
      setShowStudentModal(false);
      setStuForm({ nisn: '', name: '', classLevel: 'Kelas 5', password: '' });
      showToast('Siswa baru berhasil ditambahkan.');
      loadAllBase();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah siswa.');
    }
  };

  const handleDeleteStudent = async (id: string) => {
    await apiFetch(`/api/admin/students/${id}`, { method: 'DELETE', token: auth.token });
    showToast('Data siswa dihapus.');
    loadAllBase();
  };

  const handleImportStudentsCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCsv(text);
    const bodyRows = rows.slice(1).map((cols) => ({
      nisn: cols[0] || '',
      name: cols[1] || '',
      classLevel: cols[2] || 'Kelas 5',
      password: cols[3] || cols[0] || '',
    }));
    const res = await apiFetch<{ imported: number }>('/api/admin/students/import', {
      method: 'POST',
      token: auth.token,
      body: { students: bodyRows },
    });
    showToast(`Berhasil mengimpor ${res.imported} data siswa SD.`);
    e.target.value = '';
    loadAllBase();
  };

  const handleImportQuestionsCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCsv(text);
    const items = rows.slice(1).map((cols) => ({
      subject: cols[0] || 'Matematika',
      classLevel: cols[1] || 'Kelas 5',
      type: cols[2] === 'true_false' || cols[2] === 'essay' ? cols[2] : 'multiple_choice',
      prompt: cols[3] || '',
      options:
        cols[2] === 'essay'
          ? []
          : cols[2] === 'true_false'
          ? [
              { key: 'A', text: 'Benar' },
              { key: 'B', text: 'Salah' },
            ]
          : [
              { key: 'A', text: cols[4] || '' },
              { key: 'B', text: cols[5] || '' },
              { key: 'C', text: cols[6] || '' },
              { key: 'D', text: cols[7] || '' },
            ].filter((o) => o.text !== ''),
      correctAnswer: (cols[8] || 'A').toUpperCase(),
      points: Number(cols[9]) || 10,
    }));
    const res = await apiFetch<{ imported: number }>('/api/admin/questions/import', {
      method: 'POST',
      token: auth.token,
      body: { questions: items },
    });
    showToast(`Berhasil mengimpor ${res.imported} soal.`);
    e.target.value = '';
    loadAllBase();
  };

  const handleSaveExam = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingExam) {
        await apiFetch(`/api/admin/exams/${editingExam.id}`, {
          method: 'PUT',
          token: auth.token,
          body: examForm,
        });
        showToast('Jadwal ujian diperbarui.');
      } else {
        await apiFetch('/api/admin/exams', {
          method: 'POST',
          token: auth.token,
          body: examForm,
        });
        showToast('Jadwal ujian baru berhasil dibuat.');
      }
      setShowExamModal(false);
      setEditingExam(null);
      loadAllBase();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal ujian.');
    }
  };

  const handleRegenerateToken = async (examId: string) => {
    const res = await apiFetch<{ token: string }>(`/api/admin/exams/${examId}/regenerate-token`, {
      method: 'POST',
      token: auth.token,
    });
    showToast(`Token baru: ${res.token}`);
    loadAllBase();
  };

  const handleProctorAction = async (sessionId: string, action: 'unlock' | 'reset-device' | 'force-submit') => {
    await apiFetch(`/api/admin/sessions/${sessionId}/${action}`, {
      method: 'POST',
      token: auth.token,
    });
    showToast(
      action === 'unlock'
        ? 'Kunci pelanggaran siswa berhasil dibuka.'
        : action === 'reset-device'
        ? 'Kunci perangkat direset. Siswa dapat login kembali.'
        : 'Ujian siswa diselesaikan paksa dan dinilai.'
    );
    loadMonitoring();
    loadAllBase();
  };

  const handleSaveEssayGrades = async () => {
    if (!gradingRow) return;
    await apiFetch(`/api/admin/sessions/${gradingRow.sessionId}/grade-essay`, {
      method: 'POST',
      token: auth.token,
      body: { essayScores: essayScoresDraft },
    });
    setGradingRow(null);
    showToast('Nilai esai berhasil disimpan.');
    loadExamResults();
  };

  const handleExportResultsCsv = () => {
    if (!examResults) return;
    const headers = ['No', 'NISN', 'Nama Siswa', 'Kelas', 'Status', 'Pelanggaran', 'Skor', 'Skor Maksimal', 'Persentase (%)', 'Waktu Selesai'];
    const dataRows = examResults.results.map((r, idx) => {
      const pct = r.maxScore ? Math.round(((r.score || 0) / r.maxScore) * 100) : 0;
      return [
        idx + 1,
        r.nisn,
        r.studentName,
        r.classLevel,
        r.status,
        r.violationCount,
        r.score ?? 0,
        r.maxScore ?? 0,
        pct,
        r.submittedAt || '-',
      ];
    });
    downloadCsv(`rekap_nilai_${examResults.exam.title.replace(/[^a-zA-Z0-9]+/g, '_')}.csv`, headers, dataRows);
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ schoolName: string }>('/api/admin/settings', {
      method: 'PUT',
      token: auth.token,
      body: { schoolName: settingsSchoolName, proctorPin: settingsProctorPin },
    });
    onSchoolNameChange(res.schoolName);
    setSettingsProctorPin('');
    showToast('Pengaturan sekolah berhasil disimpan.');
    loadAllBase();
  };

  const openCreateExamModal = () => {
    setEditingExam(null);
    setExamForm({
      title: '',
      subject: 'Matematika',
      teacherName: 'Guru Kelas SD',
      classLevel: 'Kelas 5',
      durationMinutes: 45,
      maxViolations: 3,
      shuffleQuestions: true,
      shuffleOptions: true,
      allowCalculator: false,
      showResult: true,
      isActive: true,
      sebPassword: 'ujian2026',
      questionIds: questions.filter((q) => q.classLevel === 'Kelas 5').map((q) => q.id),
    });
    setShowExamModal(true);
  };

  const openEditExamModal = (ex: Exam) => {
    setEditingExam(ex);
    setExamForm({
      title: ex.title,
      subject: ex.subject,
      teacherName: ex.teacherName,
      classLevel: ex.classLevel,
      durationMinutes: ex.durationMinutes,
      maxViolations: ex.maxViolations,
      shuffleQuestions: ex.shuffleQuestions,
      shuffleOptions: ex.shuffleOptions,
      allowCalculator: ex.allowCalculator,
      showResult: ex.showResult,
      isActive: ex.isActive,
      sebPassword: ex.sebPassword || 'ujian2026',
      questionIds: ex.questionIds,
    });
    setShowExamModal(true);
  };

  const filteredQuestions =
    qFilterClass === 'ALL' ? questions : questions.filter((q) => q.classLevel === qFilterClass);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="font-display text-base font-bold whitespace-nowrap">
              Portal Guru &amp; Proktor CBT SD
            </span>
            <span className="hidden sm:inline text-xs text-slate-400">| {overview.schoolName}</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar Admin
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toast}
        </div>
      )}

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="w-full md:w-64 shrink-0 border-r border-slate-200 bg-white p-4 space-y-1">
          {[
            { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
            { id: 'monitoring', label: 'Live Monitoring', icon: Activity },
            { id: 'questions', label: 'Bank Soal SD', icon: BookOpen },
            { id: 'exams', label: 'Jadwal & Token', icon: CalendarClock },
            { id: 'students', label: 'Data Siswa SD', icon: Users },
            { id: 'results', label: 'Rekap & Nilai', icon: Award },
            { id: 'settings', label: 'Pengaturan Sekolah', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id as AdminSection)}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  active ? 'bg-sky-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-5 md:p-7 space-y-6">
          {section === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">Ringkasan Sistem CBT SD</h1>
                <p className="text-sm text-slate-600">
                  Kelola bank soal, peserta kelas 1–6, token ujian, serta pantau kejujuran ujian secara real-time.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">Total Siswa Terdaftar</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-extrabold text-slate-900">
                    {overview.totalStudents}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">Total Bank Soal</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-extrabold text-sky-700">
                    {overview.totalQuestions}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">Jadwal Ujian Aktif</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-extrabold text-emerald-700">
                    {overview.activeExams}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-semibold text-slate-500">Sedang Ujian / Terkunci</div>
                  <div className="mt-2 font-mono-tabular text-3xl font-extrabold text-amber-600">
                    {overview.activeSessions} / {overview.lockedSessions}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-900">Token Ujian Aktif Saat Ini</h2>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {exams
                    .filter((e) => e.isActive)
                    .map((ex) => (
                      <div key={ex.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <div className="text-xs font-semibold text-sky-700">{ex.classLevel}</div>
                        <div className="mt-0.5 font-bold text-slate-900 text-sm">{ex.title}</div>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="font-mono-tabular text-lg font-extrabold tracking-widest text-emerald-700">
                            {ex.token}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRegenerateToken(ex.id)}
                            className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                          >
                            Ganti Token
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {section === 'monitoring' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Live Monitoring Pengawas</h1>
                  <p className="text-xs text-slate-500">Memperbarui otomatis setiap 4 detik untuk memantau aktivitas siswa.</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedExamId}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.classLevel} — {ex.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={loadMonitoring}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Siswa (NISN)</th>
                        <th className="px-4 py-3">Kelas</th>
                        <th className="px-4 py-3">Progres</th>
                        <th className="px-4 py-3">Pelanggaran</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Tindakan Proktor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monitoringEntries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                            Belum ada peserta yang memulai ujian ini.
                          </td>
                        </tr>
                      ) : (
                        monitoringEntries.map((m) => (
                          <tr key={m.sessionId} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{m.studentName}</div>
                              <div className="text-xs font-mono-tabular text-slate-500">{m.nisn}</div>
                            </td>
                            <td className="px-4 py-3 text-slate-700">{m.classLevel}</td>
                            <td className="px-4 py-3 font-mono-tabular">
                              {m.answeredCount} / {m.totalQuestions} soal
                            </td>
                            <td className="px-4 py-3 font-mono-tabular">
                              {m.violationCount > 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  {m.violationCount}x
                                </span>
                              ) : (
                                <span className="text-emerald-700">0x (Tertib)</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold">
                              {m.status === 'locked' ? (
                                <span className="text-rose-700">TERKUNCI</span>
                              ) : m.status === 'submitted' ? (
                                <span className="text-emerald-700">
                                  Selesai ({m.score}/{m.maxScore})
                                </span>
                              ) : (
                                <span className="text-sky-700">Mengerjakan</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                              {m.status === 'locked' && (
                                <button
                                  type="button"
                                  onClick={() => handleProctorAction(m.sessionId, 'unlock')}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-800"
                                >
                                  <LockOpen className="h-3.5 w-3.5" />
                                  Buka Kunci
                                </button>
                              )}
                              {m.status !== 'submitted' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleProctorAction(m.sessionId, 'reset-device')}
                                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    Reset Perangkat
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleProctorAction(m.sessionId, 'force-submit')}
                                    className="rounded bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700"
                                  >
                                    Paksa Selesai
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'questions' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Bank Soal SD</h1>
                  <p className="text-xs text-slate-500">
                    Mendukung soal bergambar, rumus matematika/IPA (KaTeX), dan teks Arab (RTL).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'template_bank_soal_sd.csv',
                        ['Mapel', 'Kelas', 'Tipe', 'Pertanyaan', 'OpsiA', 'OpsiB', 'OpsiC', 'OpsiD', 'Kunci', 'Poin'],
                        [
                          ['Matematika', 'Kelas 5', 'multiple_choice', 'Hasil dari $12 \\times 5$ adalah ...', '50', '60', '70', '80', 'B', '10'],
                          ['IPAS', 'Kelas 4', 'true_false', 'Tumbuhan hijau melakukan fotosintesis pada siang hari.', 'Benar', 'Salah', '', '', 'A', '10'],
                        ]
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Template CSV
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Impor CSV
                    <input type="file" accept=".csv,text/csv" onChange={handleImportQuestionsCsv} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditingQuestion(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" />
                    Buat Soal Baru
                  </button>
                </div>
              </div>

              {/* Filter Class */}
              <div className="flex flex-wrap gap-1.5">
                {['ALL', ...CLASS_LEVELS].map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setQFilterClass(cls)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      qFilterClass === cls ? 'bg-sky-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {cls === 'ALL' ? 'Semua Kelas' : cls}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {filteredQuestions.map((q, idx) => (
                  <div key={q.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="text-xs font-semibold text-slate-600">
                        #{idx + 1} · {q.subject} · {q.classLevel} ·{' '}
                        {q.type === 'multiple_choice'
                          ? 'Pilihan Ganda'
                          : q.type === 'true_false'
                          ? 'Benar/Salah'
                          : 'Esai'}{' '}
                        · {q.points} Poin
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingQuestion(q)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/questions/${q.id}`, { method: 'DELETE', token: auth.token });
                            showToast('Soal dihapus.');
                            loadAllBase();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>

                    {q.imageUrl && (
                      <SafeImage src={q.imageUrl} alt="Gambar soal" className="max-h-36 rounded border border-slate-200" />
                    )}
                    <MathRenderer text={q.prompt} isRtl={q.isRtl} className="text-sm font-medium text-slate-900" />

                    {q.options.length > 0 && (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
                        {q.options.map((opt) => (
                          <div
                            key={opt.key}
                            className={`rounded border px-3 py-1.5 flex items-center gap-2 ${
                              q.correctAnswer === opt.key
                                ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="font-mono-tabular font-bold">{opt.key}.</span>
                            <MathRenderer text={opt.text} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'exams' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Jadwal &amp; Token Ujian</h1>
                  <p className="text-xs text-slate-500">
                    Atur paket ujian, token masuk, batas pelanggaran anti-curang, serta unduh file .seb.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateExamModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  <Plus className="h-4 w-4" />
                  Buat Jadwal Ujian
                </button>
              </div>

              <div className="space-y-3">
                {exams.map((ex) => (
                  <div key={ex.id} className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-sky-700">
                          {ex.classLevel} ({ex.faseGroup}) · {ex.subject}
                        </div>
                        <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">{ex.title}</h3>
                        <div className="mt-1 text-xs text-slate-600">
                          Guru: {ex.teacherName} · {ex.questionCount} soal · {ex.durationMinutes} menit · Maks.{' '}
                          {ex.maxViolations}x pelanggaran ·{' '}
                          {ex.allowCalculator ? 'Kalkulator Aktif' : 'Tanpa Kalkulator'}
                        </div>
                      </div>

                      <div className="text-right space-y-2">
                        <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5">
                          <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
                          <span className="font-mono-tabular text-sm font-extrabold tracking-widest text-emerald-800">
                            {ex.token}
                          </span>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleRegenerateToken(ex.id)}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Refresh Token
                          </button>
                          <a
                            href={`/api/public/seb-config?examId=${encodeURIComponent(ex.id)}&fase=${encodeURIComponent(ex.classLevel)}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            .seb
                          </a>
                          <button
                            type="button"
                            onClick={() => openEditExamModal(ex)}
                            className="rounded bg-sky-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-800"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/exams/${ex.id}`, { method: 'DELETE', token: auth.token });
                              showToast('Ujian dihapus.');
                              loadAllBase();
                            }}
                            className="rounded border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'students' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Data Siswa SD</h1>
                  <p className="text-xs text-slate-500">Kelola akun NISN dan PIN ujian untuk seluruh siswa.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'template_siswa_sd.csv',
                        ['NISN', 'Nama Lengkap', 'Kelas', 'Password'],
                        [
                          ['1005001', 'Bagas Pratama', 'Kelas 5', '1005001'],
                          ['1005002', 'Citra Kirana', 'Kelas 4', '1005002'],
                        ]
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Template CSV
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Impor CSV Siswa
                    <input type="file" accept=".csv,text/csv" onChange={handleImportStudentsCsv} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowStudentModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah Siswa
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">NISN</th>
                        <th className="px-4 py-3">Nama Siswa</th>
                        <th className="px-4 py-3">Kelas</th>
                        <th className="px-4 py-3">Fase</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">{s.nisn}</td>
                          <td className="px-4 py-3 text-slate-900">{s.name}</td>
                          <td className="px-4 py-3 text-slate-700">{s.classLevel}</td>
                          <td className="px-4 py-3 text-slate-500 text-xs">{s.faseGroup}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(s.id)}
                              className="rounded border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'results' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">Rekap &amp; Koreksi Nilai</h1>
                  <p className="text-xs text-slate-500">Koreksi soal uraian dan ekspor nilai ke Excel / Google Sheets (.CSV).</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={resultExamId}
                    onChange={(e) => setResultExamId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.classLevel} — {ex.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleExportResultsCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Ekspor Nilai (.CSV)
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">NISN</th>
                        <th className="px-4 py-3">Nama Siswa</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Pelanggaran</th>
                        <th className="px-4 py-3">Nilai</th>
                        <th className="px-4 py-3 text-right">Koreksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!examResults || examResults.results.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                            Belum ada hasil ujian pada paket ini.
                          </td>
                        </tr>
                      ) : (
                        examResults.results.map((r) => (
                          <tr key={r.sessionId} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono-tabular">{r.nisn}</td>
                            <td className="px-4 py-3 font-semibold text-slate-900">{r.studentName}</td>
                            <td className="px-4 py-3 text-xs">{r.status}</td>
                            <td className="px-4 py-3 font-mono-tabular">{r.violationCount}x</td>
                            <td className="px-4 py-3 font-mono-tabular font-bold text-emerald-700">
                              {r.score ?? 0} / {r.maxScore ?? 0}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setGradingRow(r);
                                  setEssayScoresDraft(r.essayScores || {});
                                }}
                                className="rounded border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Lihat Jawaban / Nilai Esai
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'settings' && (
            <div className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h1 className="font-display text-xl font-bold text-slate-900">Pengaturan Sekolah</h1>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                <strong>Penyimpanan Data Aktif:</strong>{' '}
                {overview.storageMode === 'supabase'
                  ? 'Supabase Cloud (PostgreSQL + Storage)'
                  : 'SQLite Lokal (Tambahkan SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY di Settings -> Secrets untuk beralih ke Supabase)'}
              </div>
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah Dasar</label>
                  <input
                    type="text"
                    required
                    value={settingsSchoolName}
                    onChange={(e) => setSettingsSchoolName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ubah PIN Keluar Pengawas (Opsional, min. 4 karakter)
                  </label>
                  <input
                    type="password"
                    value={settingsProctorPin}
                    onChange={(e) => setSettingsProctorPin(e.target.value)}
                    placeholder="Kosongkan jika tidak ingin mengubah"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-sky-800"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Simpan Pengaturan
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Question Editor Modal */}
      {editingQuestion !== undefined && (
        <QuestionEditorModal
          token={auth.token}
          initialQuestion={editingQuestion}
          onSaved={() => {
            setEditingQuestion(undefined);
            showToast('Soal berhasil disimpan.');
            loadAllBase();
          }}
          onClose={() => setEditingQuestion(undefined)}
        />
      )}

      {/* Add Student Modal */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAddStudent}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">Tambah Siswa SD</h3>
              <button type="button" onClick={() => setShowStudentModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NISN</label>
              <input
                type="text"
                required
                value={stuForm.nisn}
                onChange={(e) => setStuForm({ ...stuForm, nisn: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Siswa</label>
              <input
                type="text"
                required
                value={stuForm.name}
                onChange={(e) => setStuForm({ ...stuForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
              <select
                value={stuForm.classLevel}
                onChange={(e) => setStuForm({ ...stuForm, classLevel: e.target.value as ClassLevel })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {CLASS_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password / PIN (kosongkan = sama dengan NISN)
              </label>
              <input
                type="text"
                value={stuForm.password}
                onChange={(e) => setStuForm({ ...stuForm, password: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowStudentModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Exam Modal */}
      {showExamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveExam}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingExam ? 'Edit Jadwal Ujian' : 'Buat Jadwal Ujian Baru'}
              </h3>
              <button type="button" onClick={() => setShowExamModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Ujian</label>
                <input
                  type="text"
                  required
                  value={examForm.title}
                  onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                  placeholder="Contoh: Penilaian Tengah Semester — Kelas 5"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  value={examForm.subject}
                  onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Guru Pengampu</label>
                <input
                  type="text"
                  required
                  value={examForm.teacherName}
                  onChange={(e) => setExamForm({ ...examForm, teacherName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Kelas</label>
                <select
                  value={examForm.classLevel}
                  onChange={(e) => setExamForm({ ...examForm, classLevel: e.target.value as ClassLevel })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {CLASS_LEVELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Durasi (menit)</label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={examForm.durationMinutes}
                    onChange={(e) => setExamForm({ ...examForm, durationMinutes: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Batas Pelanggaran</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={examForm.maxViolations}
                    onChange={(e) => setExamForm({ ...examForm, maxViolations: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={examForm.shuffleQuestions}
                  onChange={(e) => setExamForm({ ...examForm, shuffleQuestions: e.target.checked })}
                />
                Acak Urutan Soal
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={examForm.shuffleOptions}
                  onChange={(e) => setExamForm({ ...examForm, shuffleOptions: e.target.checked })}
                />
                Acak Opsi Jawaban
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={examForm.allowCalculator}
                  onChange={(e) => setExamForm({ ...examForm, allowCalculator: e.target.checked })}
                />
                Izinkan Kalkulator di Layar
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={examForm.showResult}
                  onChange={(e) => setExamForm({ ...examForm, showResult: e.target.checked })}
                />
                Tampilkan Nilai Setelah Selesai
              </label>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-800 mb-2">
                Pilih Soal ({examForm.questionIds.length} terpilih)
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {questions.map((q) => {
                  const checked = examForm.questionIds.includes(q.id);
                  return (
                    <label key={q.id} className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setExamForm({ ...examForm, questionIds: [...examForm.questionIds, q.id] });
                          } else {
                            setExamForm({
                              ...examForm,
                              questionIds: examForm.questionIds.filter((id) => id !== q.id),
                            });
                          }
                        }}
                        className="mt-0.5"
                      />
                      <span className="flex-1">
                        <strong>
                          [{q.classLevel} · {q.subject}]
                        </strong>{' '}
                        {q.prompt.slice(0, 90)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowExamModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-bold text-white">
                Simpan Jadwal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Essay Grading & Answer Review Modal */}
      {gradingRow && examResults && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Jawaban: {gradingRow.studentName}
                </h3>
                <p className="text-xs text-slate-500">NISN {gradingRow.nisn}</p>
              </div>
              <button type="button" onClick={() => setGradingRow(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="space-y-3">
              {examResults.questions.map((q, idx) => {
                const ans = gradingRow.answers?.[q.id] || '-';
                return (
                  <div key={q.id} className="rounded-lg border border-slate-200 p-3.5 text-sm space-y-2">
                    <div className="text-xs font-semibold text-slate-500">
                      Soal {idx + 1} · {q.type === 'essay' ? 'Esai' : `Kunci: ${q.correctAnswer}`} · Maks {q.points} Poin
                    </div>
                    <MathRenderer text={q.prompt} isRtl={q.isRtl} className="font-medium text-slate-900" />
                    <div className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-800">
                      <strong>Jawaban Siswa:</strong> {ans}
                    </div>
                    {q.type === 'essay' && (
                      <div className="flex items-center gap-2 pt-1">
                        <label className="text-xs font-semibold text-slate-700">Nilai Esai (0–{q.points}):</label>
                        <input
                          type="number"
                          min={0}
                          max={q.points}
                          value={essayScoresDraft[q.id] ?? 0}
                          onChange={(e) =>
                            setEssayScoresDraft({ ...essayScoresDraft, [q.id]: Number(e.target.value) })
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-sm font-mono-tabular"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setGradingRow(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleSaveEssayGrades}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
              >
                Simpan Nilai Koreksi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
