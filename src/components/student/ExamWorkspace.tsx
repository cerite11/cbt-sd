import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  Flag,
  Link2,
  Lock,
  Maximize,
  Power,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AuthSession, Exam, ExamSession, Question } from '../../types/cbt';
import { apiFetch } from '../../utils/api';
import { MathRenderer } from '../MathRenderer';
import { SafeImage } from '../SafeImage';
import { SimpleCalculatorModal } from '../SimpleCalculatorModal';

interface ExamWorkspaceProps {
  auth: AuthSession;
  exam: Exam;
  questions: Question[];
  initialSession: ExamSession;
  onExitToPortal: (submittedInfo?: {
    showResult: boolean;
    score: number | null;
    maxScore: number | null;
    totalQuestions: number;
  }) => void;
  onForceLogout: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

function parseComplexKeys(saved: string | undefined): string[] {
  if (!saved) return [];
  return saved
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}

function parseMatchingMap(saved: string | undefined): Record<string, string> {
  if (!saved) return {};
  try {
    const parsed = JSON.parse(saved);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v.trim() !== '') {
          out[k] = v;
        }
      }
      return out;
    }
  } catch {
    // ignore invalid JSON
  }
  return {};
}

function isQuestionAnswered(q: Question, raw: string | undefined): boolean {
  if (!raw || raw.trim() === '') return false;
  if (q.type === 'complex_multiple_choice') {
    return parseComplexKeys(raw).length > 0;
  }
  if (q.type === 'matching') {
    return Object.keys(parseMatchingMap(raw)).length > 0;
  }
  return true;
}

export function ExamWorkspace({
  auth,
  exam,
  questions,
  initialSession,
  onExitToPortal,
  onForceLogout,
}: ExamWorkspaceProps) {
  const storageKey = `cbt_sd_answers_${initialSession.id}`;

  // Hydrate from local cache merged with server session answers
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      const cached = localStorage.getItem(storageKey);
      if (cached) {
        const parsed = JSON.parse(cached) as { answers?: Record<string, string> };
        return { ...initialSession.answers, ...(parsed.answers || {}) };
      }
    } catch {
      // ignore storage errors
    }
    return initialSession.answers || {};
  });

  const [doubtfulIds, setDoubtfulIds] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem(storageKey);
      if (cached) {
        const parsed = JSON.parse(cached) as { doubtfulIds?: string[] };
        if (Array.isArray(parsed.doubtfulIds)) return parsed.doubtfulIds;
      }
    } catch {
      // ignore
    }
    return initialSession.doubtfulIds || [];
  });

  const [currentIdx, setCurrentIdx] = useState(0);
  const [activeLeftKey, setActiveLeftKey] = useState<string | null>(null);
  const [fontScale, setFontScale] = useState<'normal' | 'large' | 'xlarge'>('normal');
  const [showCalculator, setShowCalculator] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [deviceConflict, setDeviceConflict] = useState(false);

  // Security / Anti-cheat states
  const [violationCount, setViolationCount] = useState(initialSession.violationCount || 0);
  const [isLocked, setIsLocked] = useState(initialSession.status === 'locked');
  const [warningModal, setWarningModal] = useState<string | null>(null);
  const [needsFullscreenPrompt, setNeedsFullscreenPrompt] = useState(false);

  // Confirm submit & Proctor exit modal (PDF Pages 7 & 9)
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showProctorExitModal, setShowProctorExitModal] = useState(false);
  const [proctorPin, setProctorPin] = useState('');
  const [proctorPinError, setProctorPinError] = useState<string | null>(null);

  // Countdown timer
  const [secondsLeft, setSecondsLeft] = useState(() => {
    const diff = Math.floor((Date.parse(initialSession.endsAt) - Date.now()) / 1000);
    return Math.max(0, diff);
  });

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const doubtfulRef = useRef(doubtfulIds);
  doubtfulRef.current = doubtfulIds;
  const isSubmittingRef = useRef(false);
  const lastViolationTimeRef = useRef(0);

  // Persist locally immediately on every change
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ answers, doubtfulIds }));
    } catch {
      // ignore
    }
  }, [answers, doubtfulIds, storageKey]);

  const syncToServer = useCallback(async () => {
    if (isSubmittingRef.current || isLocked || deviceConflict) return;
    setSyncStatus('saving');
    try {
      await apiFetch(`/api/student/sessions/${initialSession.id}/sync`, {
        method: 'POST',
        token: auth.token,
        body: {
          deviceToken: initialSession.activeDeviceToken,
          answers: answersRef.current,
          doubtfulIds: doubtfulRef.current,
        },
      });
      setSyncStatus('saved');
    } catch (err) {
      const e = err as Error & { status?: number; data?: Record<string, unknown> };
      if (e.data?.deviceConflict) {
        setDeviceConflict(true);
      } else if (e.status === 423) {
        setIsLocked(true);
      } else {
        setSyncStatus('offline');
      }
    }
  }, [auth.token, deviceConflict, initialSession.activeDeviceToken, initialSession.id, isLocked]);

  // Debounced auto-save (with slight jitter to smooth 100+ concurrent clients)
  useEffect(() => {
    const jitterMs = 3500 + Math.floor(Math.random() * 2500);
    const timer = setTimeout(() => {
      syncToServer();
    }, jitterMs);
    return () => clearTimeout(timer);
  }, [answers, doubtfulIds, syncToServer]);

  const handleFinalSubmit = useCallback(
    async (auto = false) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setSubmitting(true);
      try {
        const res = await apiFetch<{
          submitted: boolean;
          showResult: boolean;
          score: number | null;
          maxScore: number | null;
          totalQuestions: number;
        }>(`/api/student/sessions/${initialSession.id}/submit`, {
          method: 'POST',
          token: auth.token,
          body: { answers: answersRef.current },
        });
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => undefined);
        }
        onExitToPortal({
          showResult: res.showResult,
          score: res.score,
          maxScore: res.maxScore,
          totalQuestions: res.totalQuestions,
        });
      } catch (err) {
        if (!auto) {
          isSubmittingRef.current = false;
          setSubmitting(false);
          setWarningModal(err instanceof Error ? err.message : 'Gagal mengumpulkan ujian. Coba lagi.');
        }
      }
    },
    [auth.token, initialSession.id, onExitToPortal, storageKey]
  );

  // Countdown tick & auto-submit at 00:00:00
  useEffect(() => {
    const interval = setInterval(() => {
      const diff = Math.floor((Date.parse(initialSession.endsAt) - Date.now()) / 1000);
      if (diff <= 0) {
        setSecondsLeft(0);
        clearInterval(interval);
        handleFinalSubmit(true);
      } else {
        setSecondsLeft(diff);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [handleFinalSubmit, initialSession.endsAt]);

  // Anti-cheat violation logger
  const recordViolation = useCallback(
    async (type: string, message: string) => {
      if (isSubmittingRef.current || isLocked || showProctorExitModal) return;
      const now = Date.now();
      if (now - lastViolationTimeRef.current < 2000) return;
      lastViolationTimeRef.current = now;

      try {
        const res = await apiFetch<{ violationCount: number; maxViolations: number; locked: boolean }>(
          `/api/student/sessions/${initialSession.id}/violation`,
          {
            method: 'POST',
            token: auth.token,
            body: { type, message },
          }
        );
        setViolationCount(res.violationCount);
        if (res.locked) {
          setIsLocked(true);
        } else {
          setWarningModal(
            `${message}. Peringatan ke-${res.violationCount} dari batas ${res.maxViolations} kali. Jika melebihi batas, ujian akan dikunci otomatis!`
          );
        }
      } catch {
        // ignore network hiccup on violation report
      }
    },
    [auth.token, initialSession.id, isLocked, showProctorExitModal]
  );

  // Anti-cheat listeners (visibilitychange, blur, fullscreen, contextmenu, copy/paste, devtools shortcuts)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('tab_switch', 'Kamu terdeteksi berpindah tab atau menyembunyikan layar ujian');
      }
    };
    const onWindowBlur = () => {
      recordViolation('window_blur', 'Jendela ujian kehilangan fokus (membuka aplikasi lain)');
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && !isSubmittingRef.current && !isLocked) {
        setNeedsFullscreenPrompt(true);
      }
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onClipboard = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && ['I', 'i', 'J', 'j', 'C', 'c'].includes(e.key)) ||
        (e.ctrlKey && ['u', 'U', 'c', 'C', 'v', 'V'].includes(e.key))
      ) {
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'TEXTAREA' && (e.key === 'c' || e.key === 'v')) return;
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onClipboard);
    document.addEventListener('cut', onClipboard);
    document.addEventListener('paste', onClipboard);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onClipboard);
      document.removeEventListener('cut', onClipboard);
      document.removeEventListener('paste', onClipboard);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isLocked, recordViolation]);

  const checkUnlockStatus = async () => {
    try {
      const res = await apiFetch<{ exam: Exam; questions: Question[]; session: ExamSession }>(
        `/api/student/exams/${exam.id}/start`,
        {
          method: 'POST',
          token: auth.token,
          body: { token: '' }, // only works if exam doesn't reject—actually let's sync instead!
        }
      );
      if (res.session.status === 'in_progress') {
        setIsLocked(false);
        setViolationCount(res.session.violationCount);
      }
    } catch {
      // Fallback: try sync ping to see if proctor unlocked session
      try {
        await apiFetch(`/api/student/sessions/${initialSession.id}/sync`, {
          method: 'POST',
          token: auth.token,
          body: {
            deviceToken: initialSession.activeDeviceToken,
            answers: answersRef.current,
            doubtfulIds: doubtfulRef.current,
          },
        });
        setIsLocked(false);
        setViolationCount(0);
      } catch {
        // still locked
      }
    }
  };

  const handleProctorExit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProctorPinError(null);
    try {
      await apiFetch('/api/auth/verify-proctor-pin', {
        method: 'POST',
        token: auth.token,
        body: { pin: proctorPin },
      });
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen().catch(() => undefined);
      }
      setShowProctorExitModal(false);
      onForceLogout();
    } catch (err) {
      setProctorPinError(err instanceof Error ? err.message : 'PIN Pengawas salah.');
    }
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const currentQuestion = questions[currentIdx];

  // Auto-select first unmatched left item when switching to a matching question
  useEffect(() => {
    if (!currentQuestion || currentQuestion.type !== 'matching') {
      setActiveLeftKey(null);
      return;
    }
    const map = parseMatchingMap(answersRef.current[currentQuestion.id]);
    const firstUnmatched = currentQuestion.options.find((o) => !map[o.key]);
    setActiveLeftKey(firstUnmatched?.key || currentQuestion.options[0]?.key || null);
  }, [currentQuestion?.id, currentQuestion?.type, currentQuestion?.options]);

  const getVisualAnswerLetter = (q: Question, savedKey: string | undefined) => {
    if (!savedKey) return '-';
    if (q.type === 'essay') return '✓';
    if (q.type === 'complex_multiple_choice') {
      const keys = parseComplexKeys(savedKey);
      if (keys.length === 0) return '-';
      const letters = keys
        .map((k) => {
          const idx = q.options.findIndex((o) => o.key === k);
          return idx >= 0 ? OPTION_LETTERS[idx] || k : k;
        })
        .sort();
      return letters.length <= 2 ? letters.join(',') : `${letters.length}✓`;
    }
    if (q.type === 'matching') {
      const map = parseMatchingMap(savedKey);
      const matched = q.options.filter((o) => Boolean(map[o.key])).length;
      if (matched === 0) return '-';
      if (matched >= q.options.length) return '✓';
      return `${matched}/${q.options.length}`;
    }
    const idx = q.options.findIndex((o) => o.key === savedKey);
    if (idx >= 0) return OPTION_LETTERS[idx] || savedKey;
    return savedKey;
  };

  const summaryCounts = useMemo(() => {
    let answered = 0;
    let doubtful = 0;
    for (const q of questions) {
      if (isQuestionAnswered(q, answers[q.id])) answered++;
      if (doubtfulIds.includes(q.id)) doubtful++;
    }
    return {
      answered,
      doubtful,
      unanswered: questions.length - answered,
    };
  }, [answers, doubtfulIds, questions]);

  const toggleDoubtful = (qId: string) => {
    setDoubtfulIds((prev) => (prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]));
  };

  const fontClass =
    fontScale === 'xlarge' ? 'text-xl leading-relaxed' : fontScale === 'large' ? 'text-lg leading-relaxed' : 'text-base leading-relaxed';

  return (
    <div className="exam-protected min-h-screen bg-slate-100 flex flex-col">
      {/* Top Exam Header matching PDF Page 6-7 */}
      <header className="bg-sky-800 text-white border-b border-sky-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0">
            <div className="font-display text-sm sm:text-base font-bold truncate">
              CBT SD · {exam.title}
            </div>
            <div className="text-xs text-sky-200 truncate">
              {auth.student?.name} ({auth.student?.nisn} · {auth.student?.classLevel})
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Sync indicator */}
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg bg-sky-900/60 px-2.5 py-1.5 text-xs">
              <CloudCheck className="h-3.5 w-3.5 text-emerald-300" />
              <span>
                {syncStatus === 'saving'
                  ? 'Menyimpan...'
                  : syncStatus === 'offline'
                  ? 'Tersimpan di Perangkat'
                  : 'Tersinkron'}
              </span>
            </div>

            {/* Font size switcher for elementary students */}
            <div className="flex items-center rounded-lg bg-sky-900/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFontScale('normal')}
                className={`rounded px-2 py-1 font-semibold ${fontScale === 'normal' ? 'bg-white text-sky-900' : 'text-sky-100'}`}
                title="Huruf Normal"
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontScale('large')}
                className={`rounded px-2 py-1 font-semibold ${fontScale === 'large' ? 'bg-white text-sky-900' : 'text-sky-100'}`}
                title="Huruf Besar"
              >
                A+
              </button>
              <button
                type="button"
                onClick={() => setFontScale('xlarge')}
                className={`rounded px-2 py-1 font-semibold ${fontScale === 'xlarge' ? 'bg-white text-sky-900' : 'text-sky-100'}`}
                title="Huruf Sangat Besar"
              >
                A++
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 transition-colors whitespace-nowrap"
            >
              Selesai Ujian
            </button>

            <button
              type="button"
              onClick={() => {
                setProctorPin('');
                setProctorPinError(null);
                setShowProctorExitModal(true);
              }}
              title="Keluar Mode Aman (PIN Pengawas)"
              className="rounded-lg bg-sky-900/80 p-1.5 text-sky-100 hover:bg-sky-950"
            >
              <Power className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Fullscreen Reminder Banner */}
      {needsFullscreenPrompt && !isLocked && (
        <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-xs text-amber-950 flex items-center justify-between gap-3">
          <span>Disarankan tetap berada dalam Mode Layar Penuh agar lebih fokus dan aman.</span>
          <button
            type="button"
            onClick={() => {
              document.documentElement.requestFullscreen?.().catch(() => undefined);
              setNeedsFullscreenPrompt(false);
            }}
            className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-bold text-white hover:bg-amber-700"
          >
            <Maximize className="h-3.5 w-3.5" />
            Masuk Layar Penuh
          </button>
        </div>
      )}

      {/* Main Two-Column Exam Layout (PDF Page 6-7) */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 p-4 md:p-6 lg:grid-cols-12 items-start">
        {/* Left: Navigasi Soal & Calculator */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="font-display text-sm font-bold text-slate-900">Navigasi Soal</h2>
            <span className="text-xs font-mono-tabular text-slate-500">
              {summaryCounts.answered}/{questions.length} Terisi
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const savedKey = answers[q.id];
              const isAnswered = isQuestionAnswered(q, savedKey);
              const isDoubtful = doubtfulIds.includes(q.id);
              const isCurrent = idx === currentIdx;
              const letter = getVisualAnswerLetter(q, savedKey);

              let colorCls = 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50';
              if (isDoubtful) {
                colorCls = 'border-amber-500 bg-amber-400 text-slate-950';
              } else if (isAnswered) {
                colorCls = 'border-emerald-700 bg-emerald-600 text-white';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`flex h-11 items-center justify-center rounded-lg border text-xs font-bold font-mono-tabular transition-transform ${colorCls} ${
                    isCurrent ? 'ring-2 ring-sky-600 ring-offset-1 scale-[1.03]' : ''
                  }`}
                >
                  {idx + 1}. {letter}
                </button>
              );
            })}
          </div>

          {/* Legenda Warna + Teks Eksplisit */}
          <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded bg-emerald-600 inline-block" />
              <span>Hijau : Sudah menjawab ({summaryCounts.answered})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded bg-amber-400 inline-block" />
              <span>Kuning : Masih ragu-ragu ({summaryCounts.doubtful})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 rounded border border-slate-300 bg-white inline-block" />
              <span>Putih : Belum dijawab ({summaryCounts.unanswered})</span>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 flex flex-col gap-2">
            {exam.allowCalculator && (
              <button
                type="button"
                onClick={() => setShowCalculator((v) => !v)}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800"
              >
                <Calculator className="h-4 w-4" />
                {showCalculator ? 'Tutup Kalkulator' : 'Buka Kalkulator'}
              </button>
            )}
            <button
              type="button"
              onClick={syncToServer}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Simpan &amp; Cek Koneksi
            </button>
          </div>

          {violationCount > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
              Peringatan Pengawas: {violationCount} / {exam.maxViolations}
            </div>
          )}
        </aside>

        {/* Right: Soal & Pilihan Jawaban */}
        <section className="lg:col-span-8 xl:col-span-9 rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          {currentQuestion ? (
            <>
              {/* Question Header + Red Timer matching PDF Page 6-7 */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="rounded-lg bg-sky-700 px-3 py-1 text-sm font-bold text-white font-mono-tabular">
                    Soal : {currentIdx + 1}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {currentQuestion.subject} · {currentQuestion.points} Poin
                  </span>
                </div>

                <div
                  className={`rounded-lg px-4 py-1.5 font-mono-tabular text-base sm:text-lg font-extrabold text-white ${
                    secondsLeft <= 300 ? 'bg-rose-700' : 'bg-rose-600'
                  }`}
                >
                  Sisa Waktu {formatTimer(secondsLeft)}
                </div>
              </div>

              {/* Question Body */}
              <div className="p-5 sm:p-7 space-y-6">
                {currentQuestion.imageUrl && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 inline-block max-w-full">
                    <SafeImage
                      src={currentQuestion.imageUrl}
                      alt={`Gambar soal nomor ${currentIdx + 1}`}
                      zoomable
                      className="max-h-72 w-auto rounded object-contain"
                    />
                  </div>
                )}

                <MathRenderer
                  text={currentQuestion.prompt}
                  isRtl={currentQuestion.isRtl}
                  className={`text-slate-900 font-medium ${fontClass}`}
                />

                {/* Answer Options */}
                {currentQuestion.type === 'essay' ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-600">
                      Tuliskan jawaban uraian kamu di kotak di bawah ini:
                    </label>
                    <textarea
                      rows={5}
                      value={answers[currentQuestion.id] || ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.id]: e.target.value,
                        }))
                      }
                      placeholder="Ketik jawabanmu dengan jelas..."
                      className="w-full rounded-xl border border-slate-300 p-4 text-base text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                    />
                  </div>
                ) : currentQuestion.type === 'complex_multiple_choice' ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-900">
                      Pilihan Ganda Kompleks: Kamu dapat memilih lebih dari satu jawaban yang benar.
                    </div>
                    {currentQuestion.options.map((opt, optIdx) => {
                      const visualLetter = OPTION_LETTERS[optIdx] || opt.key;
                      const selectedKeys = parseComplexKeys(answers[currentQuestion.id]);
                      const isSelected = selectedKeys.includes(opt.key.toUpperCase());

                      const toggleComplexOption = () => {
                        const keyUpper = opt.key.toUpperCase();
                        const nextKeys = isSelected
                          ? selectedKeys.filter((k) => k !== keyUpper)
                          : [...selectedKeys, keyUpper].sort();
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.id]: nextKeys.join(','),
                        }));
                      };

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={toggleComplexOption}
                          className={`w-full flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-sky-400 hover:bg-sky-50/40'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold font-mono-tabular ${
                              isSelected
                                ? 'bg-white text-emerald-700'
                                : 'border border-slate-300 bg-slate-100 text-slate-700'
                            }`}
                          >
                            {isSelected ? <Check className="h-4 w-4 stroke-[3]" /> : visualLetter.toLowerCase()}
                          </span>
                          <div className="flex-1 space-y-2 pt-0.5">
                            <MathRenderer text={opt.text} className={fontClass} />
                            {opt.imageUrl && (
                              <SafeImage
                                src={opt.imageUrl}
                                alt={`Gambar opsi ${visualLetter}`}
                                className="max-h-40 rounded border border-slate-200 bg-white p-1"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : currentQuestion.type === 'matching' ? (
                  (() => {
                    const currentMap = parseMatchingMap(answers[currentQuestion.id]);
                    const rightChoices = currentQuestion.matchOptions || [];

                    const assignPair = (rightKey: string) => {
                      const targetLeft =
                        activeLeftKey ||
                        currentQuestion.options.find((o) => !currentMap[o.key])?.key ||
                        currentQuestion.options[0]?.key;
                      if (!targetLeft) return;

                      const nextMap = { ...currentMap, [targetLeft]: rightKey };
                      setAnswers((prev) => ({
                        ...prev,
                        [currentQuestion.id]: JSON.stringify(nextMap),
                      }));

                      const nextUnmatched = currentQuestion.options.find(
                        (o) => o.key !== targetLeft && !nextMap[o.key]
                      );
                      if (nextUnmatched) {
                        setActiveLeftKey(nextUnmatched.key);
                      }
                    };

                    const clearPair = (leftKey: string) => {
                      const nextMap = { ...currentMap };
                      delete nextMap[leftKey];
                      const hasRemaining = Object.keys(nextMap).length > 0;
                      setAnswers((prev) => ({
                        ...prev,
                        [currentQuestion.id]: hasRemaining ? JSON.stringify(nextMap) : '',
                      }));
                      setActiveLeftKey(leftKey);
                    };

                    return (
                      <div className="space-y-3">
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-950">
                          Menjodohkan: Klik pernyataan di kolom kiri, lalu klik pasangannya yang sesuai di kolom kanan.
                        </div>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div className="space-y-2.5">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                              1. Pernyataan Kiri
                            </div>
                            {currentQuestion.options.map((leftOpt, leftIdx) => {
                              const pairedText = currentMap[leftOpt.key];
                              const isActive = activeLeftKey === leftOpt.key;
                              return (
                                <div
                                  key={leftOpt.key}
                                  onClick={() => setActiveLeftKey(leftOpt.key)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setActiveLeftKey(leftOpt.key);
                                    }
                                  }}
                                  className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                                    isActive
                                      ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-500/30'
                                      : pairedText
                                      ? 'border-emerald-300 bg-emerald-50/70'
                                      : 'border-slate-200 bg-white hover:border-sky-300'
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5">
                                    <span
                                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold font-mono-tabular ${
                                        isActive
                                          ? 'bg-sky-700 text-white'
                                          : pairedText
                                          ? 'bg-emerald-700 text-white'
                                          : 'bg-slate-200 text-slate-700'
                                      }`}
                                    >
                                      {leftIdx + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                      <MathRenderer text={leftOpt.text} className={fontClass} />
                                      {pairedText && (
                                        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-emerald-900">
                                          <span className="inline-flex items-center gap-1.5 min-w-0 font-semibold">
                                            <Link2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                                            <MathRenderer text={pairedText} className="truncate" />
                                          </span>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              clearPair(leftOpt.key);
                                            }}
                                            title="Hapus pasangan ini"
                                            className="rounded p-0.5 text-rose-600 hover:bg-rose-50"
                                          >
                                            <X className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="space-y-2.5">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                              2. Pilihan Pasangan Kanan
                            </div>
                            {rightChoices.map((rightOpt) => {
                              const usedByCount = Object.values(currentMap).filter((v) => v === rightOpt.key).length;
                              const isPairedToActive = activeLeftKey ? currentMap[activeLeftKey] === rightOpt.key : false;
                              return (
                                <button
                                  key={rightOpt.key}
                                  type="button"
                                  onClick={() => assignPair(rightOpt.key)}
                                  className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                                    isPairedToActive
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : usedByCount > 0
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-sky-500'
                                      : 'border-slate-200 bg-white text-slate-800 hover:border-sky-500 hover:bg-sky-50/50'
                                  }`}
                                >
                                  <MathRenderer text={rightOpt.text} className={fontClass} />
                                  {usedByCount > 0 && (
                                    <span
                                      className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-bold ${
                                        isPairedToActive
                                          ? 'bg-white text-emerald-700'
                                          : 'bg-emerald-200 text-emerald-900'
                                      }`}
                                    >
                                      Dipilih
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="space-y-3">
                    {currentQuestion.options.map((opt, optIdx) => {
                      const visualLetter = OPTION_LETTERS[optIdx] || opt.key;
                      const isSelected = answers[currentQuestion.id] === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [currentQuestion.id]: opt.key,
                            }))
                          }
                          className={`w-full flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-sky-400 hover:bg-sky-50/40'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold font-mono-tabular ${
                              isSelected
                                ? 'bg-white text-emerald-700'
                                : 'border border-slate-300 bg-slate-100 text-slate-700'
                            }`}
                          >
                            {visualLetter.toLowerCase()}
                          </span>
                          <div className="flex-1 space-y-2 pt-0.5">
                            <MathRenderer text={opt.text} className={fontClass} />
                            {opt.imageUrl && (
                              <SafeImage
                                src={opt.imageUrl}
                                alt={`Gambar opsi ${visualLetter}`}
                                className="max-h-40 rounded border border-slate-200 bg-white p-1"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Bottom Navigation matching PDF Page 6-7 */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:bg-slate-300 disabled:text-slate-500"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </button>

                <button
                  type="button"
                  onClick={() => toggleDoubtful(currentQuestion.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors ${
                    doubtfulIds.includes(currentQuestion.id)
                      ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-600'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  }`}
                >
                  <Flag className="h-4 w-4" />
                  {doubtfulIds.includes(currentQuestion.id) ? 'Batal Ragu' : 'Ragu'}
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-sky-800"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
                  >
                    Selesai
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-slate-500">Soal ujian belum tersedia pada paket ini.</div>
          )}
        </section>
      </div>

      {/* Calculator Modal */}
      {showCalculator && <SimpleCalculatorModal onClose={() => setShowCalculator(false)} />}

      {/* Anti-Cheat Warning Modal */}
      {warningModal && !isLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-300 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">Peringatan Ujian Aman</h3>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{warningModal}</p>
            <button
              type="button"
              onClick={() => {
                setWarningModal(null);
                document.documentElement.requestFullscreen?.().catch(() => undefined);
              }}
              className="mt-5 w-full rounded-lg bg-sky-700 py-2.5 text-sm font-bold text-white hover:bg-sky-800"
            >
              Saya Mengerti, Kembali ke Ujian
            </button>
          </div>
        </div>
      )}

      {/* Locked by Anti-Cheat Overlay */}
      {isLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
          <div className="w-full max-w-md rounded-xl border border-rose-300 bg-white p-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-700">
              <Lock className="h-7 w-7" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900">Ujian Terkunci Sementara</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Sesi ujianmu terkunci karena sistem mendeteksi perpindahan tab/layar melebihi batas ({exam.maxViolations}{' '}
              kali). Jawabanmu aman tersimpan. Mintalah <strong>Bapak/Ibu Guru Proktor</strong> membuka kunci dari
              halaman Live Monitoring.
            </p>
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={checkUnlockStatus}
                className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
              >
                Cek Status Buka Kunci
              </button>
              <button
                type="button"
                onClick={() => onExitToPortal()}
                className="w-full rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Kembali ke Daftar Ujian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single-Device Conflict Overlay */}
      {deviceConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
          <div className="w-full max-w-md rounded-xl border border-rose-300 bg-white p-7 text-center shadow-2xl">
            <AlertTriangle className="mx-auto mb-3 h-12 w-12 text-rose-600" />
            <h3 className="font-display text-lg font-bold text-slate-900">Sesi Aktif di Perangkat Lain</h3>
            <p className="mt-2 text-sm text-slate-600">
              Akun ini sedang dibuka pada perangkat lain. Untuk keamanan ujian, satu peserta hanya diperbolehkan
              menggunakan satu perangkat aktif.
            </p>
            <button
              type="button"
              onClick={() => onExitToPortal()}
              className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              Kembali ke Daftar Ujian
            </button>
          </div>
        </div>
      )}

      {/* Confirm Submit Modal (PDF Page 7: "Akhiri Sesi") */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-slate-900">Akhiri Sesi Ujian</h3>
            <p className="mt-1 text-sm text-slate-600">Apakah kamu yakin ingin mengumpulkan jawaban sekarang?</p>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <div className="font-bold text-emerald-700 font-mono-tabular text-base">{summaryCounts.answered}</div>
                <div className="text-slate-600">Dijawab</div>
              </div>
              <div>
                <div className="font-bold text-amber-700 font-mono-tabular text-base">{summaryCounts.doubtful}</div>
                <div className="text-slate-600">Ragu-ragu</div>
              </div>
              <div>
                <div className="font-bold text-rose-700 font-mono-tabular text-base">{summaryCounts.unanswered}</div>
                <div className="text-slate-600">Kosong</div>
              </div>
            </div>

            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleFinalSubmit(false)}
                className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60"
              >
                {submitting ? 'Mengumpulkan...' : 'Ya, Kumpulkan'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proctor PIN Exit Modal (PDF Page 9) */}
      {showProctorExitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleProctorExit}
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h3 className="font-display text-base font-bold text-slate-900">Keluar Mode Ujian Aman</h3>
            <p className="mt-1 text-xs text-slate-600">
              Masukkan PIN Pengawas / Password Admin untuk keluar paksa dari sesi ujian.
            </p>
            {proctorPinError && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {proctorPinError}
              </div>
            )}
            <input
              type="password"
              required
              value={proctorPin}
              onChange={(e) => setProctorPin(e.target.value)}
              placeholder="PIN Pengawas / Admin"
              className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProctorExitModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Konfirmasi Keluar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
