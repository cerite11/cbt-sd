import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Printer,
  RefreshCw,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  Exam,
  ExamResultSummary,
  ExamSession,
  Question,
  StudentExamListItem,
} from '../../types/cbt';
import { apiFetch } from '../../utils/api';
import { SafeImage } from '../SafeImage';

interface StudentPortalProps {
  auth: AuthSession;
  onStartExamWorkspace: (payload: { exam: Exam; questions: Question[]; session: ExamSession }) => void;
  onLogout: () => void;
}

export function StudentPortal({ auth, onStartExamWorkspace, onLogout }: StudentPortalProps) {
  const student = auth.student!;
  const [activeTab, setActiveTab] = useState<'dashboard' | 'exams' | 'password'>('dashboard');
  const [agreedRules, setAgreedRules] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Exams list state
  const [exams, setExams] = useState<StudentExamListItem[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [clockText, setClockText] = useState('');
  const [dateText, setDateText] = useState('');

  // Token confirmation view (PDF Page 5-6)
  const [selectedExam, setSelectedExam] = useState<StudentExamListItem | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [startingExam, setStartingExam] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenSuccessPayload, setTokenSuccessPayload] = useState<{
    exam: Exam;
    questions: Question[];
    session: ExamSession;
  } | null>(null);

  // Result modal (PDF Page 8)
  const [resultSummary, setResultSummary] = useState<ExamResultSummary | null>(null);

  // Change password form (PDF Page 4)
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockText(
        now.toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
      setDateText(
        now.toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  const loadExams = async () => {
    setLoadingExams(true);
    try {
      const data = await apiFetch<{ exams: StudentExamListItem[] }>('/api/student/exams', {
        token: auth.token,
      });
      setExams(data.exams);
    } catch {
      // handled silently in list
    } finally {
      setLoadingExams(false);
    }
  };

  useEffect(() => {
    loadExams();
  }, []);

  const handleConfirmStart = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedExam) return;
    setTokenError(null);
    setStartingExam(true);
    try {
      const payload = await apiFetch<{ exam: Exam; questions: Question[]; session: ExamSession }>(
        `/api/student/exams/${selectedExam.id}/start`,
        {
          method: 'POST',
          token: auth.token,
          body: { token: tokenInput },
        }
      );
      // Show "Berhasil - Token Benar" dialog matching PDF Page 6
      setTokenSuccessPayload(payload);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Gagal memulai ujian.');
    } finally {
      setStartingExam(false);
    }
  };

  const handleEnterWorkspace = async () => {
    if (!tokenSuccessPayload) return;
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => undefined);
      }
    } catch {
      // fullscreen may be blocked in some browsers; ExamWorkspace also handles lock prompt
    }
    const payload = tokenSuccessPayload;
    setTokenSuccessPayload(null);
    setSelectedExam(null);
    setTokenInput('');
    onStartExamWorkspace(payload);
  };

  const handleViewResult = async (sessionId: string) => {
    try {
      const res = await apiFetch<ExamResultSummary>(`/api/student/sessions/${sessionId}/result`, {
        token: auth.token,
      });
      setResultSummary(res);
    } catch {
      // ignore
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 4) {
      setPwMessage({ type: 'err', text: 'Password baru minimal 4 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: 'err', text: 'Konfirmasi password baru tidak sama.' });
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/student/change-password', {
        method: 'POST',
        token: auth.token,
        body: { oldPassword, newPassword },
      });
      setPwMessage({ type: 'ok', text: res.message });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwMessage({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui password.' });
    }
  };

  const filteredExams = exams.filter(
    (ex) =>
      ex.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ex.subject.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Bar matching PDF Page 4-8 */}
      <header className="bg-sky-800 text-white border-b border-sky-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="font-display text-base font-bold whitespace-nowrap">
              Computer Based Test SD
            </span>
            <span className="hidden sm:inline text-xs text-sky-200">| {auth.schoolName}</span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowProfileMenu((v) => !v)}
              className="flex items-center gap-2 rounded-lg bg-sky-900/60 px-3 py-1.5 text-xs font-semibold hover:bg-sky-900 transition-colors"
            >
              <UserIcon className="h-4 w-4" />
              <span>Hai, {student.name}</span>
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl z-30">
                <div className="border-b border-slate-100 pb-2.5 mb-2.5">
                  <div className="font-bold text-sm">{student.name}</div>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    NISN {student.nisn} · {student.classLevel}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setActiveTab('password');
                    }}
                    className="flex-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    Ubah Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowLogoutModal(true);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace with Sidebar */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col md:flex-row">
        {/* Sidebar matching PDF Page 4-5 */}
        <aside className="w-full md:w-60 shrink-0 bg-slate-900 text-slate-200 p-4 space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-700 text-white font-bold">
              {student.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{student.name}</div>
              <div className="text-[11px] text-slate-400 font-mono-tabular">{student.nisn}</div>
            </div>
          </div>

          <nav className="space-y-1">
            <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500">MENU UTAMA</div>
            <button
              type="button"
              onClick={() => {
                setSelectedExam(null);
                setActiveTab('dashboard');
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                activeTab === 'dashboard' && !selectedExam
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedExam(null);
                setActiveTab('exams');
                loadExams();
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                activeTab === 'exams' || selectedExam
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              Daftar Ujian
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedExam(null);
                setActiveTab('password');
              }}
              className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                activeTab === 'password'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              Ubah Password
            </button>
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 p-5 md:p-7">
          {selectedExam ? (
            /* Token Confirmation Screen (PDF Page 5-6) */
            <div className="space-y-5">
              <div className="rounded-lg bg-amber-600 px-5 py-4 text-white">
                <h2 className="font-display text-base font-bold">Peraturan Sebelum Memulai Ujian</h2>
                <ul className="mt-2 list-disc pl-5 text-xs sm:text-sm space-y-1 text-amber-50">
                  <li>Pastikan data diri dan nama mata pelajaran yang kamu pilih sudah benar.</li>
                  <li>Masukkan 6 huruf/angka Token Ujian yang diberikan oleh Bapak/Ibu Guru atau Proktor.</li>
                  <li>Selama ujian berlangsung, dilarang berpindah tab browser atau membuka aplikasi lain.</li>
                </ul>
              </div>

              <form
                onSubmit={handleConfirmStart}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <h3 className="font-display text-lg font-bold text-slate-900 border-b border-slate-200 pb-3">
                  Konfirmasi Data Peserta &amp; Token Ujian
                </h3>

                <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                  <div className="lg:col-span-7 divide-y divide-slate-100 text-sm">
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">NISN / Nama</span>
                      <span className="col-span-2 font-medium text-slate-900">
                        {student.nisn} / {student.name}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Kelas / Fase</span>
                      <span className="col-span-2 text-slate-900">
                        {student.classLevel} ({student.faseGroup})
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Guru Pengampu</span>
                      <span className="col-span-2 text-slate-900">{selectedExam.teacherName}</span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Nama Ujian</span>
                      <span className="col-span-2 font-semibold text-slate-900">{selectedExam.title}</span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Mata Pelajaran</span>
                      <span className="col-span-2 text-slate-900">{selectedExam.subject}</span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Jumlah Soal</span>
                      <span className="col-span-2 font-mono-tabular text-slate-900">
                        {selectedExam.questionCount} Soal
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="font-semibold text-slate-600">Alokasi Waktu</span>
                      <span className="col-span-2 font-mono-tabular text-slate-900">
                        {selectedExam.durationMinutes} Menit
                      </span>
                    </div>
                    <div className="grid grid-cols-3 items-center py-3">
                      <label htmlFor="exam-token-input" className="font-semibold text-slate-800">
                        Token Ujian
                      </label>
                      <div className="col-span-2">
                        <input
                          id="exam-token-input"
                          type="text"
                          required
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                          placeholder="Ketik Token dari Guru (misal: SD2026)"
                          className="w-full max-w-xs rounded-lg border border-slate-300 px-3.5 py-2 font-mono-tabular text-sm font-bold tracking-widest uppercase focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-lg bg-emerald-700 p-4 text-sm text-white">
                      <p className="leading-relaxed">
                        Tombol <strong>Mulai</strong> akan membuka ruang ujian dalam mode layar penuh. Waktu ujian
                        mulai berjalan setelah kamu menekan tombol Mulai.
                      </p>
                      <div className="mt-4 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedExam(null);
                            setTokenInput('');
                            setTokenError(null);
                          }}
                          className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={startingExam}
                          className="rounded-lg bg-white px-5 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
                        >
                          {startingExam ? 'Memeriksa Token...' : 'Mulai Ujian'}
                        </button>
                      </div>
                    </div>

                    {tokenError && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-800 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{tokenError}</span>
                      </div>
                    )}
                  </div>
                </div>
              </form>
            </div>
          ) : activeTab === 'dashboard' ? (
            /* Dashboard & Persetujuan Ujian (PDF Page 4) */
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">Dashboard Siswa</h1>
                <p className="text-sm text-slate-600">Periksa informasi akun dan setujui peraturan sebelum ujian.</p>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                {/* Informasi Akun */}
                <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="font-display text-base font-bold text-slate-800 border-b border-slate-100 pb-3">
                    INFORMASI AKUN
                  </h2>
                  <div className="mt-5 flex flex-col items-center">
                    <div className="h-20 w-20 rounded-full border-2 border-sky-200 bg-sky-50 flex items-center justify-center text-sky-700">
                      <UserIcon className="h-10 w-10" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('password')}
                      className="mt-3 text-xs font-semibold text-sky-700 hover:underline"
                    >
                      Ubah Password Akun
                    </button>
                  </div>

                  <div className="mt-5 divide-y divide-slate-100 text-sm">
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="text-slate-500">NISN</span>
                      <span className="col-span-2 font-mono-tabular font-semibold text-slate-900">
                        {student.nisn}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="text-slate-500">Nama</span>
                      <span className="col-span-2 font-semibold text-slate-900">{student.name}</span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="text-slate-500">Kelas</span>
                      <span className="col-span-2 text-slate-900">{student.classLevel}</span>
                    </div>
                    <div className="grid grid-cols-3 py-2.5">
                      <span className="text-slate-500">Jenjang</span>
                      <span className="col-span-2 text-slate-900">{student.faseGroup}</span>
                    </div>
                    {student.homeroomTeacher && (
                      <div className="grid grid-cols-3 py-2.5">
                        <span className="text-slate-500">Wali Kelas</span>
                        <span className="col-span-2 font-medium text-slate-900">{student.homeroomTeacher}</span>
                      </div>
                    )}
                  </div>
                </section>

                {/* Peraturan, Panduan & Persetujuan (PDF Page 4) */}
                <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="font-display text-base font-bold text-slate-800 border-b border-slate-100 pb-3">
                    PERATURAN, PANDUAN DAN PERSETUJUAN UJIAN ONLINE
                  </h2>

                  <div className="mt-4 space-y-3 text-sm text-slate-700 leading-relaxed">
                    <p>Bacalah dengan saksama petunjuk dan peraturan sebelum memulai ujian:</p>
                    <ul className="list-disc pl-5 space-y-2">
                      <li>Berdoalah terlebih dahulu sebelum mulai mengerjakan soal ujian.</li>
                      <li>
                        Klik menu <strong>Daftar Ujian</strong> atau tombol <strong>Lanjut | Mulai</strong> di bawah
                        untuk melihat jadwal ujian kelasmu.
                      </li>
                      <li>
                        Kerjakan soal dengan jujur tanpa membuka buku catatan, kalkulator pribadi (kecuali diizinkan
                        pada soal tertentu), atau tab internet lain.
                      </li>
                      <li>
                        Jika mengalami kendala jaringan atau soal tidak tampil, segera lapor kepada Bapak/Ibu Guru
                        Pengawas di ruangan.
                      </li>
                    </ul>
                  </div>

                  <label className="mt-5 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreedRules}
                      onChange={(e) => setAgreedRules(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span className="text-sm font-semibold text-slate-800">
                      Klik Setuju untuk melanjutkan ujian dengan jujur dan tertib.
                    </span>
                  </label>

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowLogoutModal(true)}
                      className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
                    >
                      Batal | Keluar
                    </button>
                    <button
                      type="button"
                      disabled={!agreedRules}
                      onClick={() => {
                        setActiveTab('exams');
                        loadExams();
                      }}
                      className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 transition-colors"
                    >
                      Lanjut | Mulai
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ) : activeTab === 'password' ? (
            /* Ubah Password Form (PDF Page 4 tengah) */
            <div className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="font-display text-lg font-bold text-slate-900 border-b border-slate-100 pb-3">
                Ubah Password Siswa
              </h2>
              <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
                {pwMessage && (
                  <div
                    className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                      pwMessage.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {pwMessage.text}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password Lama</label>
                  <input
                    type="password"
                    required
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Baru (min. 4 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Password Baru</label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOldPassword('');
                      setNewPassword('');
                      setConfirmPassword('');
                      setPwMessage(null);
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
                  >
                    Update Password
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Daftar Ujian Online (PDF Page 5 & 8) */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-2xl font-bold text-slate-900">Daftar Ujian Online</h1>
                <button
                  type="button"
                  onClick={loadExams}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingExams ? 'animate-spin' : ''}`} />
                  Refresh Daftar Ujian
                </button>
              </div>

              {/* 4 Colored Summary Cards matching PDF Page 5 & 8 */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-emerald-700 p-4 text-white">
                  <div className="text-xs font-medium text-emerald-100">Peserta</div>
                  <div className="mt-1 truncate font-display text-base font-bold">{student.name}</div>
                </div>
                <div className="rounded-xl bg-sky-700 p-4 text-white">
                  <div className="text-xs font-medium text-sky-100">Kelas / Jenjang</div>
                  <div className="mt-1 truncate font-display text-base font-bold">{student.classLevel}</div>
                </div>
                <div className="rounded-xl bg-amber-500 p-4 text-slate-950">
                  <div className="text-xs font-medium text-amber-950">Tanggal</div>
                  <div className="mt-1 truncate font-display text-sm font-bold">{dateText}</div>
                </div>
                <div className="rounded-xl bg-rose-600 p-4 text-white">
                  <div className="flex items-center justify-between text-xs font-medium text-rose-100">
                    <span>Jam Sekarang</span>
                    <Clock className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-mono-tabular text-lg font-bold">{clockText}</div>
                </div>
              </div>

              {/* Tabel Daftar Nama Ujian */}
              <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">Daftar Nama Ujian</h2>
                    <p className="text-xs text-slate-500">Pilih ujian sesuai jadwal kelasmu, lalu klik Ikut Ujian.</p>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari ujian atau mapel..."
                      className="rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">No</th>
                        <th className="px-4 py-3">Nama Ujian &amp; Mapel</th>
                        <th className="px-4 py-3">Guru</th>
                        <th className="px-4 py-3">Soal / Waktu</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredExams.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                            Belum ada jadwal ujian aktif untuk {student.classLevel}. Klik Refresh atau hubungi Guru.
                          </td>
                        </tr>
                      ) : (
                        filteredExams.map((ex, idx) => (
                          <tr key={ex.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3.5 font-mono-tabular text-slate-500">{idx + 1}</td>
                            <td className="px-4 py-3.5">
                              <div className="font-semibold text-slate-900">{ex.title}</div>
                              <div className="text-xs text-slate-500">{ex.subject}</div>
                            </td>
                            <td className="px-4 py-3.5 text-slate-700">{ex.teacherName}</td>
                            <td className="px-4 py-3.5 font-mono-tabular text-slate-700">
                              {ex.questionCount} soal · {ex.durationMinutes} menit
                            </td>
                            <td className="px-4 py-3.5 text-xs font-semibold">
                              {ex.sessionStatus === 'submitted' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Selesai
                                  {ex.showResult && ex.score !== null ? ` (Nilai: ${ex.score}/${ex.maxScore})` : ''}
                                </span>
                              ) : ex.sessionStatus === 'locked' ? (
                                <span className="inline-flex items-center gap-1 text-rose-700">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Terkunci (Minta Proktor Buka)
                                </span>
                              ) : ex.sessionStatus === 'in_progress' ? (
                                <span className="text-amber-700">
                                  Sedang Dikerjakan ({ex.answeredCount}/{ex.questionCount})
                                </span>
                              ) : (
                                <span className="text-sky-700">Siap Dikerjakan</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {ex.sessionStatus === 'submitted' ? (
                                ex.sessionId && ex.showResult ? (
                                  <button
                                    type="button"
                                    onClick={() => handleViewResult(ex.sessionId!)}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                    Cetak Hasil
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-500">Terkumpul</span>
                                )
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedExam(ex);
                                    setTokenError(null);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                                >
                                  <FileCheck2 className="h-3.5 w-3.5" />
                                  {ex.sessionStatus === 'in_progress' ? 'Lanjut Ujian' : 'Ikut Ujian'}
                                </button>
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
        </main>
      </div>

      {/* Token Benar Dialog (PDF Page 6 Top) */}
      {tokenSuccessPayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">Berhasil</h3>
            <p className="mt-1 text-sm text-slate-600">
              Token Benar! Bersiap memasuki lembar soal dalam mode layar penuh.
            </p>
            <button
              type="button"
              onClick={handleEnterWorkspace}
              className="mt-5 w-full rounded-lg bg-sky-700 py-2.5 text-sm font-bold text-white hover:bg-sky-800"
            >
              OK, Mulai Mengerjakan
            </button>
          </div>
        </div>
      )}

      {/* Cetak Hasil Modal (PDF Page 8) */}
      {resultSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-700" />
                <h3 className="font-display text-lg font-bold text-slate-900">Bukti Hasil Ujian CBT SD</h3>
              </div>
              <button
                type="button"
                onClick={() => setResultSummary(null)}
                className="no-print rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-4 border-b border-slate-100 pb-4">
              <div className="h-14 w-14 overflow-hidden rounded-lg border border-slate-200 p-1">
                <SafeImage
                  src="/src/assets/images/logo_sd_cbt_1795745363393.jpg"
                  alt={resultSummary.schoolName}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <div className="font-display font-bold text-slate-900">{resultSummary.schoolName}</div>
                <div className="text-xs text-slate-600">{resultSummary.examTitle}</div>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2">
                <span className="text-slate-500">Nama Peserta</span>
                <span className="font-semibold text-slate-900">{resultSummary.studentName}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500">NISN / Kelas</span>
                <span className="font-mono-tabular text-slate-900">
                  {resultSummary.nisn} · {resultSummary.classLevel}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500">Mata Pelajaran</span>
                <span className="text-slate-900">{resultSummary.subject}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500">Guru Pengampu</span>
                <span className="text-slate-900">{resultSummary.teacherName}</span>
              </div>
              {resultSummary.homeroomTeacher && (
                <div className="flex justify-between py-2">
                  <span className="text-slate-500">Wali Kelas</span>
                  <span className="text-slate-900">{resultSummary.homeroomTeacher}</span>
                </div>
              )}
              <div className="flex justify-between py-2">
                <span className="text-slate-500">Soal Dijawab</span>
                <span className="font-mono-tabular text-slate-900">
                  {resultSummary.answeredCount} / {resultSummary.totalQuestions}
                </span>
              </div>
              <div className="flex justify-between py-3">
                <span className="font-semibold text-slate-700">Nilai Akhir</span>
                <span className="font-mono-tabular text-xl font-extrabold text-emerald-700">
                  {resultSummary.score} / {resultSummary.maxScore} ({resultSummary.percentage}%)
                </span>
              </div>
            </div>

            <div className="no-print mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800"
              >
                <Printer className="h-4 w-4" />
                Cetak / Simpan PDF
              </button>
              <button
                type="button"
                onClick={() => setResultSummary(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi Logout (PDF Page 8) */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <LogOut className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">Logout</h3>
            <p className="mt-1 text-sm text-slate-600">Apakah kamu yakin ingin keluar dari aplikasi CBT?</p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg bg-sky-700 px-5 py-2 text-sm font-bold text-white hover:bg-sky-800"
              >
                Logout
              </button>
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="rounded-lg bg-rose-600 px-5 py-2 text-sm font-bold text-white hover:bg-rose-700"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
