// Team 04 (EduCode Judge) Domain Types
// Aligned with PostgreSQL 16 schema: judge_problems, judge_submissions, judge_test_cases, judge_plagiarism_audits

export type SupportedLanguage = 'python' | 'java' | 'c' | 'cpp' | 'csharp' | 'javascript' | 'typescript' | 'html' | 'css' | 'sql' | 'php' | 'go' | 'rust' | 'kotlin' | 'swift' | 'dart' | 'ruby' | 'r' | 'bash' | 'lua';
export type JudgeVerdict = 'ACCEPTED' | 'WRONG_ANSWER' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'RUNTIME_ERROR';

export interface CurriculumSubject {
  id: string;
  code: string;
  name: string;
  school: string;
  primaryLanguage: SupportedLanguage;
  facultyName: string;
  description: string;
  requiresCoding: boolean;
}

export interface TestCaseDefinition {
  id: string;
  testCaseNumber: number;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface CodeProblem {
  id: string;
  subjectId: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  category: string;
  points: number;
  timeLimitMs: number;
  memoryLimitMb: number;
  statement: string;
  sampleInput: string;
  sampleOutput: string;
  starterCodes: Partial<Record<SupportedLanguage, string>>;
  testCases?: TestCaseDefinition[];
}

export interface TestCaseResult {
  id: string;
  testCaseNumber: number;
  verdict: JudgeVerdict;
  executionTimeMs: number;
  memoryKb: number;
  passed: boolean;
  isHidden: boolean;
  input?: string;
  expectedOutput?: string;
  actualOutput?: string;
  errorMessage?: string;
}

export interface PlagiarismComparison {
  studentA: string;
  studentB: string;
  structuralSimilarityPercentage: number;
  winnowingHashMatchCount: number;
  flaggedLogicClones: string[];
}

export interface AssessmentTestCase {
  id?: string;
  input_data: string;
  expected_output: string;
  is_hidden: boolean;
  marks_weight: number;
}

export interface CourseOption {
  id: string;
  code: string;
  title: string;
  language: SupportedLanguage | string;
  semester?: string;
  faculty_id?: string;
  max_seats?: number;
}

export interface CodingAssessment {
  id: string;
  course_id: string;
  course_code: string;
  course_title: string;
  course_language: SupportedLanguage | string;
  title: string;
  assessment_type: 'LAB_TEST' | 'ASSIGNMENT';
  creation_mode: 'MANUAL' | 'AI_TOPIC';
  topic_tags?: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
  problem_statement: string;
  input_output_format?: string;
  constraints?: string;
  starter_code: string;
  total_marks: number;
  logic_weight_pct: number;
  quality_weight_pct: number;
  duration_minutes: number;
  strict_tab_lock: boolean;
  is_published: boolean;
  test_cases: AssessmentTestCase[];
  total_sets?: number;
  assigned_set_index?: number;
  grounded_notes?: Array<{ id: string; title: string; subject_code?: string; category?: string; unit_topic?: string }>;
  question_sets?: QuestionSetEntry[];
  questions?: ExtractedQuestionCard[];
  attempt_id?: string | null;
  attempt_status?: string | null;
  reg_no?: string | null;
  system_no?: string | null;
  assessment_mode?: 'LAB' | 'REMOTE' | string | null;
  remote_request_status?: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED' | string | null;
  remaining_seconds?: number | null;
  created_at?: string;
}

export interface RemoteAssessmentRequest {
  id: string;
  assessment_id: string;
  assessment_title?: string;
  course_code?: string;
  student_id: string;
  student_name: string;
  usn: string;
  reason?: string;
  location_note?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by?: string | null;
  reviewer_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface CourseSyllabusUnit {
  unitNumber: number;
  unitTitle: string;
  topics: string[];
  learningOutcomes: string[];
  weeklyLabSchedule: string;
}

export interface CourseSyllabus {
  course_id: string;
  subject_code: string;
  subject_title: string;
  overview: string;
  linked_runtime: string;
  modules: CourseSyllabusUnit[];
  updated_at?: string;
}

export type CourseNoteCategory = 'Lab Manual' | 'Reading Material' | 'Practice Material';

export interface CourseNote {
  id: string;
  course_id: string;
  subject_code: string;
  title: string;
  category: CourseNoteCategory;
  unit_topic: string;
  file_name: string;
  file_type: string;
  r2_key: string;
  r2_url?: string;
  storage_mode?: string;
  file_size_bytes: number;
  extracted_text: string;
  indexed_for_ai: boolean;
  created_at: string;
}

export interface ClassAssignment {
  id: string;
  course_id: string;
  subject_code: string;
  course_title?: string;
  note_id?: string | null;
  note_title?: string | null;
  unit_topic: string;
  title: string;
  description: string;
  language: string;
  starter_code: string;
  due_at: string;
  max_marks: number;
  is_published: boolean;
  submissions_count: number;
  my_submission?: { status: string; score: number; submitted_at: string } | null;
  created_at?: string;
}

export interface ExtractedQuestionCard {
  id: string;
  set_index: number;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  marks: number;
  problem_statement: string;
  input_output_format: string;
  constraints: string;
  starter_code: string;
  grounded_in?: string[];
  test_cases: AssessmentTestCase[];
}

export interface QuestionSetEntry {
  set_index: number;
  question?: ExtractedQuestionCard;
  questions?: ExtractedQuestionCard[];
}

export interface StudentCodingStation {
  stationId: string; // e.g. "PC-01" | "Remote" | "Practice"
  sessionKey?: string;
  sessionMode?: 'LAB' | 'PRACTICE' | 'EXAM' | string;
  startedAt?: string;
  stationNumber: number;
  ipAddress: string;
  studentUsn: string;
  studentName: string;
  school: string;
  subjectCode: string;
  language: SupportedLanguage;
  status: 'ACTIVE' | 'RUNNING' | 'IDLE' | 'OFFLINE';
  currentProblemTitle: string;
  assignedSetIndex?: number | null;
  sessionMinutes: number;
  activeMinutes: number;
  idleMinutes: number;
  totalSubmissions: number;
  acceptedSubmissions: number;
  lastActiveTime: string;
}

export interface StudentLabTimeRecord {
  usn: string;
  name: string;
  school: string;
  subjectCode: string;
  subjectName: string;
  totalHoursSpent: number;
  weeklyHours: number;
  activeRatioPercent: number;
  submissionsCount: number;
  accuracyRatePercent: number;
  assignedStation: string;
  lastActive: string;
  status: 'ONLINE' | 'AWAY' | 'COMPLETED';
}

export type PracticeModeLabel = 'AI Practice' | 'Free Practice' | 'Exam';

export interface PracticeModeSessionLog {
  id: string;
  studentName: string;
  studentUsn: string;
  subjectCode: string;
  subjectName?: string;
  school: string;
  practiceMode: PracticeModeLabel;
  language: string;
  topicOrProject: string;
  stationId?: string;
  timeSpentSeconds: number;
  activeSeconds?: number;
  idleSeconds?: number;
  runsCount: number;
  passedTests?: number;
  totalTests?: number;
  testPassRate: number | null;
  activeTypingRatio: number;
  status: 'In Progress' | 'Completed';
  sessionStartedAt?: string;
  timestamp: string;
}

