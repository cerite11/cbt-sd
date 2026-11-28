import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  MonitorCheck,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { GradeGroup, PortalInfo } from '../types/cbt';
import { SafeImage } from './SafeImage';

interface PortalLandingProps {
  portalInfo: PortalInfo;
  onSelectFaseToLogin: (fase: GradeGroup) => void;
  onGoStudentLogin: () => void;
  onGoAdminLogin: () => void;
}

export function PortalLanding({
  portalInfo,
  onSelectFaseToLogin,
  onGoStudentLogin,
  onGoAdminLogin,
}: PortalLandingProps) {
  const [selectedFase, setSelectedFase] = useState<GradeGroup | null>(null);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showSebInfoModal, setShowSebInfoModal] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#beranda"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SiComBaT SD
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#beranda" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Beranda
            </a>
            <a href="#pilih-kelas" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Pilih Kelas
            </a>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Panduan Siswa
            </button>
            <button
              type="button"
              onClick={onGoStudentLogin}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Login Siswa
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onGoAdminLogin}
              className="rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
            >
              Portal Guru &amp; Proktor
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="beranda" className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
          {/* Left Panel: Welcome & Fase Selection (PDF Page 1 Left) */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 md:p-8 shadow-xs">
            <div className="flex flex-col items-center text-center border-b border-slate-100 pb-6">
              <div className="mb-4 h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                <SafeImage
                  src="/src/assets/images/logo_sd_cbt_1795745363393.jpg"
                  alt={`Logo ${portalInfo.schoolName}`}
                  className="h-full w-full object-contain"
                />
              </div>
              <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 [text-wrap:balance]">
                Selamat Datang di Sistem CBT Sekolah Dasar
              </h1>
              <p className="mt-1.5 text-sm font-medium text-slate-600">{portalInfo.schoolName}</p>
            </div>

            {/* Apa itu Sistem CBT SD */}
            <div className="mt-6 rounded-lg border border-sky-200 bg-sky-50/70 overflow-hidden">
              <div className="bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>Apa itu Sistem CBT Sekolah Dasar?</span>
              </div>
              <div className="p-4 text-sm leading-relaxed text-slate-700 space-y-2">
                <p>
                  <strong>Sistem CBT (Computer Based Test)</strong> atau <strong>SiComBaT SD</strong> adalah
                  platform ujian berbasis komputer untuk siswa Sekolah Dasar (Kelas 1 hingga Kelas 6).
                </p>
                <p>
                  Platform ini memudahkan adik-adik mengerjakan ulangan harian, asesmen sumatif, dan latihan soal
                  secara tertib, interaktif, dilengkapi dukungan gambar soal dan rumus matematika yang jelas.
                </p>
              </div>
            </div>

            {/* Pilih Link Sesuai Kelas / Fase */}
            <div id="pilih-kelas" className="mt-6">
              <div className="rounded-t-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white">
                Silakan pilih jenjang kelas kamu untuk memulai ujian
              </div>
              <div className="rounded-b-lg border border-t-0 border-slate-200 bg-slate-50/60 p-4 space-y-3">
                {portalInfo.faseSummary.map((item) => (
                  <button
                    key={item.faseGroup}
                    type="button"
                    onClick={() => setSelectedFase(item.faseGroup)}
                    className="w-full flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-5 py-4 text-left hover:border-sky-400 hover:bg-sky-50/40 transition-colors group"
                  >
                    <div>
                      <div className="font-display text-base font-bold text-slate-900 group-hover:text-sky-800">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">{item.description}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs font-medium text-emerald-700 font-mono-tabular">
                        {item.activeExamCount} Ujian Aktif
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-sky-700">Masuk →</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Right Panel: Tata Cara & Panduan (PDF Page 1 Right) */}
          <aside className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 md:p-8 shadow-xs space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Tata Cara Penggunaan Aplikasi CBT SD
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                Ujian dapat dikerjakan langsung menggunakan Mode Ujian Aman di browser (Fullscreen Anti-Curang)
                maupun melalui aplikasi Safe Exam Browser (SEB) di komputer sekolah.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors"
              >
                <FileText className="h-4 w-4 shrink-0" />
                Baca Panduan Ujian Siswa SD
              </button>

              <button
                type="button"
                onClick={() => setShowSebInfoModal(true)}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-sky-700" />
                Info Mode Ujian Aman &amp; File .seb
              </button>

              <a
                href="/api/public/seb-config?fase=Sekolah%20Dasar"
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-800 transition-colors"
              >
                <Download className="h-4 w-4 shrink-0" />
                Unduh Konfigurasi Ujian (.seb)
              </a>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Persiapan Sebelum Ujian</h3>
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Gunakan Laptop, PC Lab Sekolah, Chromebook, atau Tablet dengan browser terbaru.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Pastikan jam pada perangkat sudah sesuai dengan waktu lokal (WIB/WITA/WIT).</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Siapkan <strong>NISN</strong> dan <strong>PIN/Password</strong> serta <strong>Token Ujian</strong> dari Bapak/Ibu Guru.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Selama ujian berlangsung, jangan berpindah tab atau menutup layar penuh agar ujian tidak terkunci.</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        {portalInfo.schoolName} · Sistem Evaluasi &amp; Ujian Berbasis Komputer Sekolah Dasar
      </footer>

      {/* Modal Pilihan Masuk Kelas / Unduh .seb (PDF Page 2 adaptation) */}
      {selectedFase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">{selectedFase}</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Pilih cara membuka aplikasi ujian untuk jenjang ini:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFase(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup pilihan"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={() => {
                  const fase = selectedFase;
                  setSelectedFase(null);
                  onSelectFaseToLogin(fase);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
              >
                <MonitorCheck className="h-4 w-4" />
                Masuk Langsung ke Portal Login Siswa
              </button>

              <a
                href={`/api/public/seb-config?fase=${encodeURIComponent(selectedFase)}`}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <Download className="h-4 w-4 text-sky-700" />
                Unduh File .seb ({selectedFase})
              </a>
            </div>

            <p className="mt-4 text-xs text-slate-500 leading-relaxed">
              Catatan: Jika sekolah tidak mewajibkan aplikasi Safe Exam Browser terpisah, langsung pilih{' '}
              <strong>Masuk Langsung ke Portal Login Siswa</strong> karena sistem sudah dilengkapi Mode Layar Penuh
              Anti-Curang bawaan.
            </p>
          </div>
        </div>
      )}

      {/* Panduan Siswa Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h3 className="font-display text-xl font-bold text-slate-900">
                Panduan Ujian Online untuk Siswa SD
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="mt-5 space-y-4 text-sm text-slate-700">
              <li className="rounded-lg border border-slate-200 p-4">
                <div className="font-bold text-slate-900">1. Masuk (Login) dengan NISN &amp; PIN</div>
                <p className="mt-1">
                  Masukkan nomor NISN dan Password/PIN yang diberikan oleh Wali Kelas, lalu tekan tombol{' '}
                  <strong>Masuk Ujian</strong>.
                </p>
              </li>
              <li className="rounded-lg border border-slate-200 p-4">
                <div className="font-bold text-slate-900">2. Periksa Biodata &amp; Setujui Peraturan</div>
                <p className="mt-1">
                  Di halaman Dashboard, cek nama dan kelasmu. Centang kotak persetujuan kejujuran lalu klik{' '}
                  <strong>Lanjut | Mulai</strong> untuk melihat Daftar Ujian.
                </p>
              </li>
              <li className="rounded-lg border border-slate-200 p-4">
                <div className="font-bold text-slate-900">3. Pilih Ujian &amp; Masukkan Token</div>
                <p className="mt-1">
                  Klik tombol hijau <strong>Ikut Ujian</strong> pada mata pelajaran yang sedang berlangsung, masukkan
                  6 huruf/angka <strong>Token Ujian</strong> dari Guru/Proktor, lalu klik <strong>Mulai</strong>.
                </p>
              </li>
              <li className="rounded-lg border border-slate-200 p-4">
                <div className="font-bold text-slate-900">4. Arti Warna Nomor Soal</div>
                <p className="mt-1">
                  <strong>Hijau</strong> berarti soal sudah dijawab, <strong>Kuning</strong> berarti masih ragu-ragu
                  (jangan lupa dicek kembali!), dan <strong>Putih</strong> berarti belum dijawab.
                </p>
              </li>
              <li className="rounded-lg border border-slate-200 p-4">
                <div className="font-bold text-slate-900">5. Selesai Ujian &amp; Logout</div>
                <p className="mt-1">
                  Setelah semua soal selesai dikerjakan, klik <strong>Selesai Ujian</strong> di nomor terakhir atau
                  bagian atas layar, klik <strong>Ya</strong>, lalu jangan lupa <strong>Logout</strong> jika memakai
                  komputer sekolah.
                </p>
              </li>
            </ol>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"
              >
                Mengerti, Tutup Panduan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info SEB Modal */}
      {showSebInfoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">Mode Ujian Aman &amp; File .seb</h3>
              <button
                type="button"
                onClick={() => setShowSebInfoModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-700 leading-relaxed">
              <p>
                Aplikasi CBT SD ini mendukung dua lapisan keamanan:
              </p>
              <p>
                <strong>1. Mode Layar Penuh Anti-Curang Bawaan (Web):</strong> Berjalan otomatis di Chrome, Edge,
                Chromebook, atau Tablet tanpa instalasi tambahan. Sistem mengunci layar penuh, mendeteksi pindah tab,
                memblokir klik kanan &amp; salin-tempel, serta mengunci satu sesi per perangkat.
              </p>
              <p>
                <strong>2. Safe Exam Browser (.seb):</strong> Untuk ruang lab komputer Windows/Mac yang sudah
                terpasang SEB, unduh file <code>.seb</code> dari tombol di halaman utama atau dari jadwal ujian di
                Portal Admin.
              </p>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSebInfoModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
