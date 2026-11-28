export type GradeGroup =
  | 'Kelas 1-2 (Fase A)'
  | 'Kelas 3-4 (Fase B)'
  | 'Kelas 5-6 (Fase C)';

export type ClassLevel =
  | 'Kelas 1'
  | 'Kelas 2'
  | 'Kelas 3'
  | 'Kelas 4'
  | 'Kelas 5'
  | 'Kelas 6';

export type QuestionType =
  | 'multiple_choice'
  | 'complex_multiple_choice'
  | 'matching'
  | 'true_false'
  | 'essay';

export type UserRole = 'student' | 'admin';

export type TeacherRoleType = 'Wali Kelas' | 'Guru Mapel' | 'Guru Kelas & Mapel';

export type TeacherClassScope = ClassLevel | 'Semua Kelas';

export interface TeacherProfile {
  id: string;
  nip: string;
  name: string;
  roleType: TeacherRoleType;
  classLevel: TeacherClassScope;
  subject: string;
  createdAt: string;
}

export interface StudentProfile {
  id: string;
  nisn: string;
  name: string;
  classLevel: ClassLevel;
  faseGroup: GradeGroup;
  schoolName: string;
  homeroomTeacher?: string;
  createdAt: string;
}

export interface AuthSession {
  token: string;
  role: UserRole;
  student?: StudentProfile;
  adminName?: string;
  schoolName: string;
}

export interface QuestionOption {
  key: string;
  text: string;
  imageUrl?: string | null;
  matchText?: string;
}

export interface QuestionMatchOption {
  key: string;
  text: string;
}

export interface Question {
  id: string;
  subject: string;
  classLevel: ClassLevel;
  type: QuestionType;
  prompt: string;
  imageUrl?: string | null;
  isRtl: boolean;
  options: QuestionOption[];
  matchOptions?: QuestionMatchOption[];
  correctAnswer?: string;
  points: number;
  createdAt: string;
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  teacherName: string;
  classLevel: ClassLevel;
  faseGroup: GradeGroup;
  durationMinutes: number;
  token?: string;
  startTime: string;
  endTime: string;
  maxViolations: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  allowCalculator: boolean;
  showResult: boolean;
  isActive: boolean;
  sebPassword?: string;
  questionIds: string[];
  questionCount: number;
  createdAt: string;
}

export interface StudentExamListItem extends Exam {
  sessionId?: string | null;
  sessionStatus: 'not_started' | 'in_progress' | 'locked' | 'submitted';
  answeredCount: number;
  score: number | null;
  maxScore: number | null;
  submittedAt: string | null;
}

export interface ViolationEvent {
  type: string;
  message: string;
  timestamp: string;
}

export interface ExamSession {
  id: string;
  examId: string;
  studentId: string;
  status: 'in_progress' | 'locked' | 'submitted';
  startedAt: string;
  endsAt: string;
  submittedAt: string | null;
  violationCount: number;
  violations: ViolationEvent[];
  answers: Record<string, string>;
  doubtfulIds: string[];
  score: number | null;
  maxScore: number | null;
  essayScores: Record<string, number>;
  activeDeviceToken: string;
}

export interface MonitoringEntry {
  sessionId: string;
  studentId: string;
  nisn: string;
  studentName: string;
  classLevel: string;
  status: 'in_progress' | 'locked' | 'submitted';
  answeredCount: number;
  totalQuestions: number;
  violationCount: number;
  violations: ViolationEvent[];
  score: number | null;
  maxScore: number | null;
  startedAt: string;
  submittedAt: string | null;
  updatedAt: string;
}

export interface ExamResultSummary {
  sessionId: string;
  examTitle: string;
  subject: string;
  teacherName: string;
  homeroomTeacher?: string;
  studentName: string;
  nisn: string;
  classLevel: string;
  schoolName: string;
  startedAt: string;
  submittedAt: string;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  score: number;
  maxScore: number;
  percentage: number;
  showResult: boolean;
}

export interface PortalInfo {
  schoolName: string;
  needsAdminSetup: boolean;
  faseSummary: Array<{
    faseGroup: GradeGroup;
    label: string;
    description: string;
    activeExamCount: number;
  }>;
}
