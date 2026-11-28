import { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, X } from 'lucide-react';
import type { AuthSession, Exam, ExamSession, GradeGroup, PortalInfo, Question } from './types/cbt';
import { apiFetch } from './utils/api';
import { PortalLanding } from './components/PortalLanding';
import { LoginView } from './components/LoginView';
import { StudentPortal } from './components/student/StudentPortal';
import { ExamWorkspace } from './components/student/ExamWorkspace';
import { AdminPortal } from './components/admin/AdminPortal';

type AppView = 'landing' | 'login' | 'student_portal' | 'exam_workspace' | 'admin_portal';

export default function App() {
  const [portalInfo, setPortalInfo] = useState<PortalInfo>({
    schoolName: 'SD Negeri Nusantara 01',
    needsAdminSetup: false,
    faseSummary: [
      {
        faseGroup: 'Kelas 1-2 (Fase A)',
        label: 'Kelas 1 & 2 (Fase A)',
        description: 'Ujian & Kuis Literasi, Numerasi Dasar, dan Pendidikan Pancasila',
        activeExamCount: 0,
      },
      {
        faseGroup: 'Kelas 3-4 (Fase B)',
        label: 'Kelas 3 & 4 (Fase B)',
        description: 'Asesmen Matematika, IPAS, Bahasa Indonesia, dan PAI',
        activeExamCount: 0,
      },
      {
        faseGroup: 'Kelas 5-6 (Fase C)',
        label: 'Kelas 5 & 6 (Fase C)',
        description: 'Asesmen Sumatif, Persiapan Ujian Sekolah SD, dan Numerasi',
        activeExamCount: 0,
      },
    ],
  });

  const [view, setView] = useState<AppView>('landing');
  const [loginMode, setLoginMode] = useState<'student' | 'admin'>('student');
  const [preselectedFase, setPreselectedFase] = useState<GradeGroup | null>(null);
  const [auth, setAuth] = useState<AuthSession | null>(null);

  const [activeExamPayload, setActiveExamPayload] = useState<{
    exam: Exam;
    questions: Question[];
    session: ExamSession;
  } | null>(null);

  const [submittedResultBanner, setSubmittedResultBanner] = useState<{
    showResult: boolean;
    score: number | null;
    maxScore: number | null;
    totalQuestions: number;
  } | null>(null);

  const loadPortalInfo = useCallback(async () => {
    try {
      const info = await apiFetch<PortalInfo>('/api/public/portal-info');
      setPortalInfo(info);
    } catch {
      // keep fallback state if backend is restarting
    }
  }, []);

  useEffect(() => {
    loadPortalInfo();
  }, [loadPortalInfo]);

  const handleLogout = () => {
    setAuth(null);
    setActiveExamPayload(null);
    setSubmittedResultBanner(null);
    setPreselectedFase(null);
    setLoginMode('student');
    setView('login');
  };

  if (view === 'exam_workspace' && auth?.role === 'student' && activeExamPayload) {
    return (
      <ExamWorkspace
        auth={auth}
        exam={activeExamPayload.exam}
        questions={activeExamPayload.questions}
        initialSession={activeExamPayload.session}
        onExitToPortal={(submittedInfo) => {
          setActiveExamPayload(null);
          if (submittedInfo) {
            setSubmittedResultBanner(submittedInfo);
          }
          setView('student_portal');
        }}
        onForceLogout={handleLogout}
      />
    );
  }

  if (view === 'student_portal' && auth?.role === 'student') {
    return (
      <>
        {submittedResultBanner && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSubmittedResultBanner(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                {submittedResultBanner.showResult ? (
                  <Award className="h-7 w-7" />
                ) : (
                  <CheckCircle2 className="h-7 w-7" />
                )}
              </div>
              <h3 className="font-display text-xl font-bold text-slate-900">Ujian Selesai!</h3>
              <p className="mt-1 text-sm text-slate-600">
                Terima kasih telah mengerjakan ujian dengan jujur dan tertib.
              </p>
              {submittedResultBanner.showResult && submittedResultBanner.score !== null && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="text-xs font-semibold text-emerald-800">Skor Otomatis Sementara</div>
                  <div className="mt-1 font-mono-tabular text-3xl font-extrabold text-emerald-700">
                    {submittedResultBanner.score} / {submittedResultBanner.maxScore}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => setSubmittedResultBanner(null)}
                className="mt-5 w-full rounded-lg bg-sky-700 py-2.5 text-sm font-bold text-white hover:bg-sky-800"
              >
                Lihat Daftar Ujian
              </button>
            </div>
          </div>
        )}
        <StudentPortal
          auth={auth}
          onStartExamWorkspace={(payload) => {
            setSubmittedResultBanner(null);
            setActiveExamPayload(payload);
            setView('exam_workspace');
          }}
          onLogout={handleLogout}
        />
      </>
    );
  }

  if (view === 'admin_portal' && auth?.role === 'admin') {
    return (
      <AdminPortal
        auth={auth}
        onSchoolNameChange={(name) => {
          setPortalInfo((prev) => ({ ...prev, schoolName: name }));
          setAuth((prev) => (prev ? { ...prev, schoolName: name } : prev));
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (view === 'login') {
    return (
      <LoginView
        schoolName={portalInfo.schoolName}
        needsAdminSetup={portalInfo.needsAdminSetup}
        initialMode={loginMode}
        preselectedFase={preselectedFase}
        onAdminSetupComplete={() => {
          setPortalInfo((prev) => ({ ...prev, needsAdminSetup: false }));
        }}
        onSuccess={(session) => {
          setAuth(session);
          setView(session.role === 'admin' ? 'admin_portal' : 'student_portal');
        }}
        onBackHome={() => {
          setPreselectedFase(null);
          setView('landing');
          loadPortalInfo();
        }}
      />
    );
  }

  return (
    <PortalLanding
      portalInfo={portalInfo}
      onSelectFaseToLogin={(fase) => {
        setPreselectedFase(fase);
        setLoginMode('student');
        setView('login');
      }}
      onGoStudentLogin={() => {
        setPreselectedFase(null);
        setLoginMode('student');
        setView('login');
      }}
      onGoAdminLogin={() => {
        setPreselectedFase(null);
        setLoginMode('admin');
        setView('login');
      }}
    />
  );
}
