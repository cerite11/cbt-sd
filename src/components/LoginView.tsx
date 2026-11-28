import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, Shield, User } from 'lucide-react';
import type { AuthSession, GradeGroup } from '../types/cbt';
import { apiFetch } from '../utils/api';
import { SafeImage } from './SafeImage';

interface LoginViewProps {
  schoolName: string;
  needsAdminSetup: boolean;
  initialMode: 'student' | 'admin';
  preselectedFase?: GradeGroup | null;
  onSuccess: (session: AuthSession) => void;
  onAdminSetupComplete: () => void;
  onBackHome: () => void;
}

export function LoginView({
  schoolName,
  needsAdminSetup,
  initialMode,
  preselectedFase,
  onSuccess,
  onAdminSetupComplete,
  onBackHome,
}: LoginViewProps) {
  const [mode, setMode] = useState<'student' | 'admin'>(initialMode);
  const [nisn, setNisn] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  // First-run Admin setup fields
  const [setupSchoolName, setSetupSchoolName] = useState(schoolName);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupProctorPin, setSetupProctorPin] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStudentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AuthSession>('/api/auth/student/login', {
        method: 'POST',
        body: { nisn, password: studentPassword },
      });
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<AuthSession>('/api/auth/admin/login', {
        method: 'POST',
        body: { password: adminPassword },
      });
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password Admin tidak valid.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupPassword.length < 6) {
      setError('Password Admin minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<AuthSession>('/api/auth/admin/setup', {
        method: 'POST',
        body: {
          schoolName: setupSchoolName,
          password: setupPassword,
          proctorPin: setupProctorPin || setupPassword,
        },
      });
      onAdminSetupComplete();
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun admin.');
    } finally {
      setLoading(false);
    }
  };

  const quickFillSample = (sampleNisn: string) => {
    setNisn(sampleNisn);
    setStudentPassword(sampleNisn);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-between px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={onBackHome}
          className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Halaman Awal
        </button>

        {/* Login Card matching PDF Page 3 */}
        <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 h-16 w-16 overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
              <SafeImage
                src="/src/assets/images/logo_sd_cbt_1795745363393.jpg"
                alt={schoolName}
                className="h-full w-full object-contain"
              />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-900">CBT Sekolah Dasar</h1>
            <p className="mt-0.5 text-xs font-medium text-sky-700">
              {preselectedFase ? `${schoolName} · ${preselectedFase}` : schoolName}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('student');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'student' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Login Siswa SD
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('admin');
                setError(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'admin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Guru / Admin Proktor
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {mode === 'student' ? (
            <form onSubmit={handleStudentSubmit} className="mt-5 space-y-4">
              <div className="text-center text-xs font-semibold tracking-wider text-slate-500">
                MASUK PESERTA UJIAN
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="student-nisn">
                  NISN / Username Siswa
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="student-nisn"
                    type="text"
                    required
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="Contoh: 1001001"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="student-pin">
                  Password / PIN Ujian
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="student-pin"
                    type="password"
                    required
                    value={studentPassword}
                    onChange={(e) => setStudentPassword(e.target.value)}
                    placeholder="Masukkan PIN atau Password"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-sky-700 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60 transition-colors"
              >
                {loading ? 'Memeriksa Akun...' : 'Masuk Ujian'}
              </button>

              {/* Helper example matching PDF Page 3 */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-2">
                <div className="font-semibold text-slate-800">Contoh Akun Uji Coba Siswa SD:</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => quickFillSample('1001001')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                  >
                    Kelas 5 (1001001)
                  </button>
                  <button
                    type="button"
                    onClick={() => quickFillSample('1002001')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                  >
                    Kelas 3 (1002001)
                  </button>
                  <button
                    type="button"
                    onClick={() => quickFillSample('1003001')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                  >
                    Kelas 2 (1003001)
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Klik salah satu tombol di atas untuk mengisi otomatis NISN &amp; PIN contoh, atau hubungi Guru jika
                  mengalami gagal login.
                </p>
              </div>
            </form>
          ) : needsAdminSetup ? (
            <form onSubmit={handleAdminSetup} className="mt-5 space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Aktivasi Pertama Kali:</strong> Buat password Admin / Proktor Sekolah untuk mengelola bank
                soal, siswa, jadwal, dan pemantauan ujian.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah Dasar</label>
                <input
                  type="text"
                  required
                  value={setupSchoolName}
                  onChange={(e) => setSetupSchoolName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password Admin Baru (min. 6 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Buat password admin"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Password Admin</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="Ulangi password admin"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIN Keluar Pengawas (Opsional, untuk Mode Aman)
                </label>
                <input
                  type="password"
                  value={setupProctorPin}
                  onChange={(e) => setSetupProctorPin(e.target.value)}
                  placeholder="Kosongkan untuk samakan dengan password admin"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <Shield className="h-4 w-4" />
                {loading ? 'Menyimpan...' : 'Aktifkan & Masuk Portal Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="mt-5 space-y-4">
              <div className="text-center text-xs font-semibold tracking-wider text-slate-500">
                MASUK GURU / ADMIN PROKTOR
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="admin-password">
                  Password Admin / Proktor
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="admin-password"
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Masukkan password admin"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {loading ? 'Memverifikasi...' : 'Masuk Portal Admin'}
              </button>
            </form>
          )}
        </div>
      </div>

      <footer className="mt-8 text-center text-xs text-slate-500">
        {schoolName} · SiComBaT SD
      </footer>
    </div>
  );
}
