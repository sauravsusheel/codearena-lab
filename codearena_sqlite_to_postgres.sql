-- ============================================================================
-- CodeArena SQLite -> PostgreSQL (Neon-Compatible) Full Schema & Data Migration
-- Generated from: server/data/codearena.sqlite
-- Safe to copy-paste into Neon SQL Editor and safe to re-run
-- ============================================================================

-- 1. SCHEMA (Core + LMS + Smart Assessment Tables)
CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE,
    name TEXT,
    school TEXT,
    primary_language TEXT,
    faculty_name TEXT,
    description TEXT,
    requires_coding INTEGER
);

CREATE TABLE IF NOT EXISTS problems (
    id TEXT PRIMARY KEY,
    subject_id TEXT,
    title TEXT,
    difficulty TEXT,
    category TEXT,
    points INTEGER,
    time_limit_ms INTEGER,
    memory_limit_mb INTEGER,
    statement TEXT,
    sample_input TEXT,
    sample_output TEXT,
    starter_codes TEXT,
    version INTEGER DEFAULT 1,
    published INTEGER DEFAULT 1,
    created_by TEXT,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS test_cases (
    id TEXT PRIMARY KEY,
    problem_id TEXT,
    test_case_number INTEGER,
    input TEXT,
    expected_output TEXT,
    is_hidden INTEGER,
    weight INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    role TEXT,
    usn TEXT UNIQUE,
    password_hash TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT,
    external_id TEXT UNIQUE
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    role TEXT,
    expires_at TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    semester TEXT,
    subject_code TEXT,
    problem_id TEXT,
    language TEXT,
    code TEXT,
    version INTEGER DEFAULT 1,
    updated_at TEXT,
    UNIQUE (user_id, semester, subject_code, problem_id, language)
);

CREATE TABLE IF NOT EXISTS draft_versions (
    id TEXT PRIMARY KEY,
    draft_id TEXT,
    version INTEGER,
    code TEXT,
    saved_at TEXT
);

CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    problem_id TEXT,
    language TEXT,
    source_code TEXT,
    verdict TEXT,
    passed INTEGER,
    total INTEGER,
    runtime_ms INTEGER,
    memory_mb REAL,
    marks REAL,
    created_at TEXT,
    quality_json TEXT,
    exam_id TEXT,
    lms_section_id TEXT,
    plagiarism_score REAL DEFAULT 0,
    queue_status TEXT DEFAULT 'COMPLETED',
    queue_started_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS stations (
    id TEXT PRIMARY KEY,
    station_number INTEGER UNIQUE,
    ip_address TEXT,
    row_name TEXT,
    os TEXT,
    cpu_cores INTEGER,
    ram_gb INTEGER,
    gpu_model TEXT,
    sandbox_runtime TEXT,
    status TEXT,
    cpu_usage_pct INTEGER,
    ram_usage_pct INTEGER,
    student_usn TEXT,
    student_name TEXT,
    subject_code TEXT,
    language TEXT,
    current_problem_title TEXT,
    session_minutes INTEGER,
    active_minutes INTEGER,
    idle_minutes INTEGER,
    total_submissions INTEGER,
    accepted_submissions INTEGER,
    last_heartbeat TEXT,
    incident_notes TEXT,
    agent_token TEXT,
    hardware_json TEXT
);

CREATE TABLE IF NOT EXISTS time_records (
    usn TEXT,
    name TEXT,
    school TEXT,
    subject_code TEXT,
    subject_name TEXT,
    total_hours REAL,
    weekly_hours REAL,
    active_ratio REAL,
    submissions INTEGER,
    accuracy REAL,
    assigned_station TEXT,
    last_active TEXT,
    status TEXT,
    PRIMARY KEY (usn, subject_code)
);

CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    station_id TEXT,
    category TEXT,
    severity TEXT,
    description TEXT,
    reported_by TEXT,
    reported_at TEXT,
    status TEXT,
    assigned_to TEXT,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS broadcasts (
    id TEXT PRIMARY KEY,
    message TEXT,
    severity TEXT,
    created_by TEXT,
    created_at TEXT,
    active INTEGER
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT,
    entity_type TEXT,
    entity_id TEXT,
    details TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    title TEXT,
    subject_code TEXT,
    starts_at TEXT,
    ends_at TEXT,
    status TEXT,
    submission_limit INTEGER DEFAULT 5,
    auto_submit INTEGER DEFAULT 1,
    published INTEGER DEFAULT 0,
    created_by TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS exam_problems (
    exam_id TEXT,
    problem_id TEXT,
    position INTEGER,
    PRIMARY KEY (exam_id, problem_id)
);

CREATE TABLE IF NOT EXISTS exam_sessions (
    id TEXT PRIMARY KEY,
    exam_id TEXT,
    user_id TEXT,
    started_at TEXT,
    last_seen_at TEXT,
    submitted_at TEXT,
    locked INTEGER DEFAULT 0,
    UNIQUE (exam_id, user_id)
);

CREATE TABLE IF NOT EXISTS exam_submissions (
    exam_id TEXT,
    user_id TEXT,
    submission_id TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS question_versions (
    id TEXT PRIMARY KEY,
    problem_id TEXT,
    version INTEGER,
    snapshot_json TEXT,
    created_at TEXT,
    created_by TEXT
);

CREATE TABLE IF NOT EXISTS gradebook (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    subject_code TEXT,
    assessment_type TEXT,
    assessment_id TEXT,
    marks REAL,
    max_marks REAL,
    locked INTEGER DEFAULT 0,
    overridden INTEGER DEFAULT 0,
    updated_at TEXT,
    UNIQUE (user_id, subject_code, assessment_type, assessment_id)
);

CREATE TABLE IF NOT EXISTS plagiarism_reviews (
    id TEXT PRIMARY KEY,
    submission_id TEXT,
    compared_submission_id TEXT,
    similarity REAL,
    evidence_json TEXT,
    status TEXT DEFAULT 'PENDING',
    reviewed_by TEXT,
    reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    title TEXT,
    message TEXT,
    severity TEXT,
    read_at TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS learning_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    subject_code TEXT,
    event_type TEXT,
    minutes INTEGER,
    metadata_json TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    window_start BIGINT,
    count INTEGER
);

CREATE TABLE IF NOT EXISTS remedial_assignments (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    subject_code TEXT,
    topic TEXT,
    required_minutes INTEGER DEFAULT 30,
    completed_minutes INTEGER DEFAULT 0,
    status TEXT DEFAULT 'REQUIRED',
    created_at TEXT,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS exam_eligibility (
    user_id TEXT,
    subject_code TEXT,
    eligible INTEGER DEFAULT 0,
    approved INTEGER DEFAULT 0,
    approved_by TEXT,
    approved_at TEXT,
    reason TEXT,
    updated_at TEXT,
    PRIMARY KEY (user_id, subject_code)
);

CREATE TABLE IF NOT EXISTS station_commands (
    id TEXT PRIMARY KEY,
    station_id TEXT NOT NULL,
    command TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'QUEUED',
    created_at TIMESTAMPTZ NOT NULL,
    acknowledged_at TIMESTAMPTZ,
    result TEXT
);

CREATE TABLE IF NOT EXISTS system_errors (
    id TEXT PRIMARY KEY,
    severity TEXT,
    source TEXT,
    message TEXT,
    stack TEXT,
    request_id TEXT,
    created_at TEXT,
    resolved INTEGER DEFAULT 0,
    resolved_by TEXT,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS backups (
    id TEXT PRIMARY KEY,
    kind TEXT,
    location TEXT,
    size_bytes INTEGER,
    checksum TEXT,
    created_at TEXT,
    status TEXT
);

CREATE TABLE IF NOT EXISTS academic_terms (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    status TEXT DEFAULT 'PLANNED',
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS lms_courses (
    id TEXT PRIMARY KEY,
    course_code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    credits INTEGER DEFAULT 3,
    subject_id TEXT,
    department TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS lms_sections (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    term_id TEXT NOT NULL,
    section_code TEXT NOT NULL,
    room TEXT,
    schedule_json TEXT,
    capacity INTEGER DEFAULT 60,
    status TEXT DEFAULT 'ACTIVE',
    created_at TEXT,
    UNIQUE (course_id, term_id, section_code)
);

CREATE TABLE IF NOT EXISTS lms_enrollments (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    enrollment_status TEXT DEFAULT 'ENROLLED',
    enrolled_at TEXT,
    completed_at TEXT,
    UNIQUE (section_id, user_id)
);

CREATE TABLE IF NOT EXISTS lms_faculty_assignments (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    assignment_role TEXT DEFAULT 'FACULTY',
    assigned_at TEXT,
    active INTEGER DEFAULT 1,
    UNIQUE (section_id, user_id)
);

CREATE TABLE IF NOT EXISTS lms_course_problems (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL,
    problem_id TEXT NOT NULL,
    assessment_type TEXT DEFAULT 'PRACTICE',
    available_from TEXT,
    due_at TEXT,
    required INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 0,
    weight REAL DEFAULT 1,
    published INTEGER DEFAULT 1,
    created_by TEXT,
    created_at TEXT,
    UNIQUE (section_id, problem_id)
);

CREATE TABLE IF NOT EXISTS lms_learning_modules (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL,
    title TEXT NOT NULL,
    topic TEXT,
    position INTEGER DEFAULT 1,
    required_minutes INTEGER DEFAULT 0,
    published INTEGER DEFAULT 1,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS lms_module_progress (
    id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    completed_minutes INTEGER DEFAULT 0,
    status TEXT DEFAULT 'NOT_STARTED',
    completed_at TEXT,
    updated_at TEXT,
    UNIQUE (module_id, user_id)
);

CREATE TABLE IF NOT EXISTS lms_audit_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    section_id TEXT,
    event_type TEXT NOT NULL,
    entity_id TEXT,
    metadata_json TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    language TEXT,
    semester TEXT,
    faculty_id TEXT,
    max_seats INTEGER DEFAULT 60,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS enrollments (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    course_id TEXT NOT NULL,
    status TEXT DEFAULT 'ACTIVE',
    enrolled_at TEXT,
    UNIQUE (student_id, course_id)
);

CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    title TEXT NOT NULL,
    assessment_type TEXT DEFAULT 'LAB_TEST',
    creation_mode TEXT DEFAULT 'MANUAL',
    topic_tags TEXT,
    problem_statement TEXT,
    starter_code TEXT,
    total_marks INTEGER DEFAULT 100,
    logic_weight_pct INTEGER DEFAULT 70,
    quality_weight_pct INTEGER DEFAULT 30,
    duration_minutes INTEGER DEFAULT 60,
    strict_tab_lock INTEGER DEFAULT 1,
    is_published INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS assessment_test_cases (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL,
    input_data TEXT,
    expected_output TEXT,
    is_hidden INTEGER DEFAULT 1,
    marks_weight INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS student_attempts (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    status TEXT DEFAULT 'IN_PROGRESS',
    started_at TEXT,
    remaining_seconds INTEGER,
    current_code TEXT,
    violation_reason TEXT,
    appeal_reason TEXT,
    appeal_status TEXT DEFAULT 'NONE',
    reg_no TEXT,
    system_no TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (assessment_id, student_id)
);

CREATE TABLE IF NOT EXISTS proctor_audit_logs (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    actor_id TEXT,
    notes TEXT,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS gradebook_records (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    assessment_id TEXT NOT NULL,
    auto_logic_marks REAL DEFAULT 0,
    auto_quality_marks REAL DEFAULT 0,
    auto_total_marks REAL DEFAULT 0,
    faculty_override_marks REAL,
    final_marks REAL DEFAULT 0,
    re_eval_requested INTEGER DEFAULT 0,
    student_dispute_note TEXT,
    faculty_override_reason TEXT,
    overridden_by TEXT,
    overridden_at TEXT,
    passed_cases INTEGER DEFAULT 0,
    total_cases INTEGER DEFAULT 0,
    quality_score INTEGER DEFAULT 0,
    reg_no TEXT,
    system_no TEXT,
    submitted_at TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (attempt_id)
);

CREATE TABLE IF NOT EXISTS practice_projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    project_name TEXT NOT NULL,
    subject_code TEXT,
    subject_name TEXT,
    topic TEXT,
    language TEXT NOT NULL,
    language_label TEXT,
    files_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Backward-compatible column upgrades
ALTER TABLE users ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS lms_section_id TEXT;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS queue_started_at TIMESTAMPTZ;
ALTER TABLE student_attempts ADD COLUMN IF NOT EXISTS reg_no TEXT;
ALTER TABLE student_attempts ADD COLUMN IF NOT EXISTS system_no TEXT;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS passed_cases INTEGER DEFAULT 0;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS total_cases INTEGER DEFAULT 0;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS quality_score INTEGER DEFAULT 0;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS reg_no TEXT;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS system_no TEXT;
ALTER TABLE gradebook_records ADD COLUMN IF NOT EXISTS submitted_at TEXT;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_problem ON submissions (problem_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_station_heartbeat ON stations (last_heartbeat);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_external_id ON users (external_id);

-- 2. DATA MIGRATION (from server/data/codearena.sqlite)

-- Table: users (10 rows)
INSERT INTO "users" ("id", "name", "role", "usn", "password_hash", "active", "created_at", "external_id") VALUES
    ('demo-student', 'Demo Student', 'STUDENT', '1CU23CS001', 'e91591cd67813c81eeed38ea65ebafd4:2d972dada803e94fe5bd8c1db5afc3641bad75a9823e0e7fe995af45cf1ad461dd61bbfcde13de6941383808936a568084b3797814cdbc0e34cecf9b6a9e420c', 1, '2026-11-17T06:30:22.825Z', NULL),
    ('demo-faculty', 'Demo Faculty', 'FACULTY', 'FAC001', '145ff969c817ceccf495ac7191876bfa:13380ed9887302aa1e7ae6f0e887a13c3e93fb0ae7d954c9c2fbd89ae03e91e79a5c1aa4dc11251327df9c002e70dbafa7c820098fae3a07abbce9b150e274cc', 1, '2026-11-17T06:30:22.860Z', NULL),
    ('demo-admin', 'CodeArena Admin', 'SUPER_ADMIN', 'ADMIN001', 'f4fc5f37e59536c6e1ed19257a1341ba:bc780238d3a75416b66983de95395cdba5db393d73ab34868a73eac612379dda7d19a64bca012171d09ac488c22db33a3ef0c5d8a4c88682e9e0a80f98fee46a', 1, '2026-11-17T06:30:22.894Z', NULL),
    ('lab-agent', 'Lab Station Agent', 'LAB_INSTRUCTOR', 'LAB001', 'd4a52ced74080528a33fd4a7bdd3f582:e4b33d9e4cf5989ee5f211173048d08223548f336704692d686204313bc41b6dc19bf7f6de60eb549000f093543018f721a63ad9491f87b85c391ac231d67e37', 1, '2026-11-17T06:30:22.927Z', NULL),
    ('usr_std_01', 'Arjun Kumar', 'STUDENT', '24MCA003', '7b6c55fc657e8c8748946d3993da50d1:013e22dbac17ad63ea1dfdc2480da5abc868fc239ddb58bc3be10a429f492e57089b51f72d0c4d53da2e844c20aca56fccbcd89789ec4f44775682d16d4bc792', 1, '2026-11-17T06:30:22.986Z', 'usr_std_01'),
    ('usr_fac_01', 'Deepak B', 'FACULTY', 'CUP2025/00303', 'ba7ad1fe271d30e2c6a6db63af4b5e0e:0cd4398c2a917a37ea182bec77cb2452d05acf1e9270abdef7ae61327336cad26bd87500860b10a58af88d620cdb3e5542783ce0b0383543aab3a505165b2a34', 1, '2026-11-17T06:30:23.018Z', 'usr_fac_01'),
    ('usr_coord_01', 'Dr. Anita Desai', 'COORDINATOR', 'CUP2022/00084', '30cc8e5e998200588beed2a10ee8c8a3:e29094413a1efcaf057c8fdb26b99719e1da1c2f16e3cc866c840d8f3b5195e0c2bcd911f9c7f90df95385cce0bf9ca1cb99074a2c49457928a275c37a568564', 1, '2026-11-17T06:30:23.053Z', 'usr_coord_01'),
    ('usr_lab_01', 'Vinay Varma', 'LAB_INSTRUCTOR', 'CUP2024/00112', 'b560265a4f0360e6b9b023624c442723:1c383dc256302243603a86cd3aed6b69d20262dec87167760dfd9f78e2f16a01653ec528ba1dfdf14d7550a39e3fbe0958cd2dc4cda5888771f22a81b8d3ad14', 1, '2026-11-17T06:30:23.087Z', 'usr_lab_01'),
    ('usr_adm_01', 'Dr. R. Sharma', 'SUPER_ADMIN', 'CUA2021/00001', 'c9c4d3c5e47e65013f29ad507fd48e92:8012bc443bad7936f7a8b2e3555a3472837112a8bb2b559834dcd84cd110ba0e46963297f7139a8ec44cd22cd2e5653add4e4a0c16ce7ca2844991322ba62906', 1, '2026-11-17T06:30:23.120Z', 'usr_adm_01'),
    ('portal-usr_exam_ctrl_01', 'Dr. S. Ranganath', 'STUDENT', 'CUP2021/00052', '4c98b07698ccf41017ff46d6836e9332:95839857af55926bda6fdc0e0074f7eb39a8d7e6e6654a0ef6571debe30bbcaa8dc6db6c80b99ade9a2c49f998f6da8238d42fb4ef84b21e2136ae791dc45624', 1, '2026-12-03T06:09:54.683Z', 'usr_exam_ctrl_01')
ON CONFLICT DO NOTHING;

-- Table: sessions (0 rows)

-- Table: subjects (3 rows)
INSERT INTO "subjects" ("id", "code", "name", "school", "primary_language", "faculty_name", "description", "requires_coding") VALUES
    ('subj_py', 'PRG301', 'Advanced Python & Algorithmic Design', 'School of Engineering (MCA / CS)', 'python', 'Deepak B (Faculty Lead)', 'High-performance Python and algorithms.', 1),
    ('subj_java', 'OOP202', 'Enterprise Systems & Java Architecture', 'School of Engineering', 'java', 'Dr. Anita Desai', 'Java architecture and concurrency.', 1),
    ('subj_cpp', 'SYS101', 'Systems Programming & Operating Engines', 'School of Engineering', 'cpp', 'Vinay Varma', 'Modern C++ systems programming.', 1)
ON CONFLICT DO NOTHING;

-- Table: problems (3 rows)
INSERT INTO "problems" ("id", "subject_id", "title", "difficulty", "category", "points", "time_limit_ms", "memory_limit_mb", "statement", "sample_input", "sample_output", "starter_codes", "version", "published", "created_by", "created_at", "updated_at") VALUES
    ('prob_101', 'subj_py', 'Array Range Sum Query', 'EASY', 'Prefix Sums', 100, 2000, 256, 'Given N integers, print their sum.', E'5\n10 20 30 40 50', '150', E'{"python":"import sys\\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || E' print(sum(map(int,a[1:n+1])))","cpp":"#include <iostream>\\nint main(){int n' || chr(59) || 'if(!(std::cin>>n))return 0' || chr(59) || 'long long s=0,x' || chr(59) || 'for(int i=0' || chr(59) || 'i<n' || chr(59) || 'i++){std::cin>>x' || chr(59) || 's+=x' || chr(59) || E'}std::cout<<s<<\\"\\\\n\\"' || chr(59) || '}","java":"import java.util.*' || chr(59) || ' public class Solution{public static void main(String[]x){Scanner s=new Scanner(System.in)' || chr(59) || 'int n=s.nextInt()' || chr(59) || 'long z=0' || chr(59) || 'for(int i=0' || chr(59) || 'i<n' || chr(59) || 'i++)z+=s.nextLong()' || chr(59) || 'System.out.println(z)' || chr(59) || E'}}","javascript":"const a=require(''fs'').readFileSync(0,''utf8'').trim().split(/\\\\s+/)' || chr(59) || 'let n=+a[0],s=0' || chr(59) || 'for(let i=1' || chr(59) || 'i<=n' || chr(59) || 'i++)s+=+a[i]' || chr(59) || 'console.log(s)' || chr(59) || '","go":"package main' || chr(59) || E' import \\"fmt\\"' || chr(59) || ' func main(){var n int' || chr(59) || 'fmt.Scan(&n)' || chr(59) || 'var s,x int64' || chr(59) || 'for i:=0' || chr(59) || 'i<n' || chr(59) || 'i++{fmt.Scan(&x)' || chr(59) || 's+=x}' || chr(59) || 'fmt.Println(s)}"}', 1, 1, 'demo-faculty', '2026-11-17T06:30:22.929Z', '2026-11-17T06:30:22.929Z'),
    ('prob_102', 'subj_java', 'Concurrent Bank Account Ledger', 'MEDIUM', 'Concurrency', 150, 2500, 512, 'Apply deposit and withdrawal operations and print final balance.', E'1000\nDEPOSIT 250\nWITHDRAW 100\nEND', '1150', '{"java":"import java.util.*' || chr(59) || ' public class Solution{public static void main(String[]a){Scanner s=new Scanner(System.in)' || chr(59) || 'long b=s.nextLong()' || chr(59) || 'while(s.hasNext()){String op=s.next()' || chr(59) || E'if(op.equals(\\"END\\"))break' || chr(59) || 'long n=s.nextLong()' || chr(59) || E'if(op.equals(\\"DEPOSIT\\"))b+=n' || chr(59) || 'else b-=n' || chr(59) || '}System.out.println(b)' || chr(59) || '}}"}', 1, 1, 'demo-faculty', '2026-11-17T06:30:22.930Z', '2026-11-17T06:30:22.930Z'),
    ('prob_103', 'subj_cpp', 'Fast Matrix Transpose', 'HARD', 'Matrices', 200, 1000, 128, 'Transpose an N x M matrix.', E'2 3\n1 2 3\n4 5 6', E'1 4\n2 5\n3 6', E'{"cpp":"#include <iostream>\\n#include <vector>\\nint main(){int n,m' || chr(59) || 'std::cin>>n>>m' || chr(59) || 'std::vector<std::vector<int>>a(n,std::vector<int>(m))' || chr(59) || 'for(auto&r:a)for(auto&x:r)std::cin>>x' || chr(59) || 'for(int j=0' || chr(59) || 'j<m' || chr(59) || 'j++){for(int i=0' || chr(59) || 'i<n' || chr(59) || E'i++)std::cout<<a[i][j]<<(i+1==n?''\\\\n'':'' '')' || chr(59) || '}}"}', 1, 1, 'demo-faculty', '2026-11-17T06:30:22.931Z', '2026-11-17T06:30:22.931Z')
ON CONFLICT DO NOTHING;

-- Table: test_cases (7 rows)
INSERT INTO "test_cases" ("id", "problem_id", "test_case_number", "input", "expected_output", "is_hidden", "weight") VALUES
    ('prob_101_1', 'prob_101', 1, E'5\n10 20 30 40 50', '150', 0, 1),
    ('prob_101_2', 'prob_101', 2, E'4\n1 2 3 4', '10', 0, 1),
    ('prob_101_3', 'prob_101', 3, E'1\n42', '42', 1, 1),
    ('prob_102_1', 'prob_102', 1, E'1000\nDEPOSIT 250\nWITHDRAW 100\nEND', '1150', 0, 1),
    ('prob_102_2', 'prob_102', 2, E'0\nDEPOSIT 1000\nWITHDRAW 250\nEND', '750', 1, 1),
    ('prob_103_1', 'prob_103', 1, E'2 3\n1 2 3\n4 5 6', E'1 4\n2 5\n3 6', 0, 1),
    ('prob_103_2', 'prob_103', 2, E'1 1\n42', '42', 1, 1)
ON CONFLICT DO NOTHING;

-- Table: question_versions (0 rows)

-- Table: academic_terms (1 rows)
INSERT INTO "academic_terms" ("id", "code", "name", "starts_at", "ends_at", "status", "created_at") VALUES
    ('term_2026_27_odd', '2026-27-ODD', 'Odd Semester 2026-27', '2026-07-01T00:00:00.000Z', '2026-12-31T23:59:59.999Z', 'ACTIVE', '2026-11-17T06:30:23.124Z')
ON CONFLICT DO NOTHING;

-- Table: lms_courses (3 rows)
INSERT INTO "lms_courses" ("id", "course_code", "title", "description", "credits", "subject_id", "department", "active", "created_at", "updated_at") VALUES
    ('course_prg301', 'PRG301', 'Advanced Python & Algorithmic Design', 'High-performance Python and algorithms.', 3, 'subj_py', 'School of Engineering (MCA / CS)', 1, '2026-11-17T06:30:23.125Z', '2026-11-17T06:30:23.125Z'),
    ('course_oop202', 'OOP202', 'Enterprise Systems & Java Architecture', 'Java architecture and concurrency.', 3, 'subj_java', 'School of Engineering', 1, '2026-11-17T06:30:23.127Z', '2026-11-17T06:30:23.127Z'),
    ('course_sys101', 'SYS101', 'Systems Programming & Operating Engines', 'Modern C++ systems programming.', 3, 'subj_cpp', 'School of Engineering', 1, '2026-11-17T06:30:23.128Z', '2026-11-17T06:30:23.128Z')
ON CONFLICT DO NOTHING;

-- Table: lms_sections (3 rows)
INSERT INTO "lms_sections" ("id", "course_id", "term_id", "section_code", "room", "schedule_json", "capacity", "status", "created_at") VALUES
    ('section_prg301_2026_27_a', 'course_prg301', 'term_2026_27_odd', 'A', 'CodeArena Lab', '{"days":["MON","WED"],"start":"09:00","end":"11:00"}', 60, 'ACTIVE', '2026-11-17T06:30:23.125Z'),
    ('section_oop202_2026_27_a', 'course_oop202', 'term_2026_27_odd', 'A', 'CodeArena Lab', '{"days":["MON","WED"],"start":"09:00","end":"11:00"}', 60, 'ACTIVE', '2026-11-17T06:30:23.127Z'),
    ('section_sys101_2026_27_a', 'course_sys101', 'term_2026_27_odd', 'A', 'CodeArena Lab', '{"days":["MON","WED"],"start":"09:00","end":"11:00"}', 60, 'ACTIVE', '2026-11-17T06:30:23.128Z')
ON CONFLICT DO NOTHING;

-- Table: lms_enrollments (5 rows)
INSERT INTO "lms_enrollments" ("id", "section_id", "user_id", "enrollment_status", "enrolled_at", "completed_at") VALUES
    ('7038553b-9b57-4e3c-ad4b-c61b1ead575d', 'section_prg301_2026_27_a', 'demo-student', 'ENROLLED', '2026-11-17T06:30:23.126Z', NULL),
    ('2ea692f0-6e52-49ba-b00d-5f6f545caa1e', 'section_prg301_2026_27_a', 'usr_std_01', 'ENROLLED', '2026-11-17T06:30:23.126Z', NULL),
    ('17dc8b30-479b-437a-914e-234a731e50c2', 'section_oop202_2026_27_a', 'usr_std_01', 'ENROLLED', '2026-11-17T06:33:34.532Z', NULL),
    ('a1ed6202-c8e5-4154-aa32-41327940face', 'section_sys101_2026_27_a', 'usr_std_01', 'ENROLLED', '2026-11-17T06:33:37.499Z', NULL),
    ('4dfc0b39-7f4d-44ac-a8db-81b58000a310', 'section_prg301_2026_27_a', 'portal-usr_exam_ctrl_01', 'ENROLLED', '2026-12-03T06:52:12.486Z', NULL)
ON CONFLICT DO NOTHING;

-- Table: lms_faculty_assignments (3 rows)
INSERT INTO "lms_faculty_assignments" ("id", "section_id", "user_id", "assignment_role", "assigned_at", "active") VALUES
    ('2238cee3-315a-499d-b16a-0df763925a32', 'section_prg301_2026_27_a', 'usr_fac_01', 'FACULTY', '2026-11-17T06:30:23.125Z', 1),
    ('7aaa05c4-8a53-48cb-8930-96fa9ab825cb', 'section_oop202_2026_27_a', 'usr_coord_01', 'FACULTY', '2026-11-17T06:30:23.128Z', 1),
    ('f45e8c11-ae17-43c0-9ca2-6d441506c306', 'section_sys101_2026_27_a', 'usr_lab_01', 'FACULTY', '2026-11-17T06:30:23.129Z', 1)
ON CONFLICT DO NOTHING;

-- Table: lms_course_problems (3 rows)
INSERT INTO "lms_course_problems" ("id", "section_id", "problem_id", "assessment_type", "available_from", "due_at", "required", "max_attempts", "weight", "published", "created_by", "created_at") VALUES
    ('7f9b4c38-0737-4f4c-a051-a7c5f6c2a562', 'section_prg301_2026_27_a', 'prob_101', 'PRACTICE', '2026-11-17T06:30:23.127Z', NULL, 1, 0, 1, 1, 'usr_fac_01', '2026-11-17T06:30:23.127Z'),
    ('250a9816-5dd7-4f4b-ad23-7241e21dfd1d', 'section_oop202_2026_27_a', 'prob_102', 'PRACTICE', '2026-11-17T06:30:23.128Z', NULL, 1, 0, 1, 1, 'usr_coord_01', '2026-11-17T06:30:23.128Z'),
    ('ac20e6f4-fdc8-4570-b8e7-a2d0cba16c51', 'section_sys101_2026_27_a', 'prob_103', 'PRACTICE', '2026-11-17T06:30:23.129Z', NULL, 1, 0, 1, 1, 'usr_lab_01', '2026-11-17T06:30:23.129Z')
ON CONFLICT DO NOTHING;

-- Table: lms_learning_modules (0 rows)

-- Table: lms_module_progress (0 rows)

-- Table: lms_audit_events (7 rows)
INSERT INTO "lms_audit_events" ("id", "user_id", "section_id", "event_type", "entity_id", "metadata_json", "created_at") VALUES
    ('b7988f88-18e9-4328-9a1b-8bca33c76c3e', 'usr_std_01', 'section_oop202_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-11-17T06:33:34.534Z'),
    ('cbcd26b9-4d0f-4648-b5cf-4224e1100a87', 'usr_std_01', 'section_sys101_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-11-17T06:33:37.500Z'),
    ('c0e66d63-53f0-4597-acc5-a74bb13d1930', 'usr_std_01', 'section_prg301_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-11-17T06:33:39.468Z'),
    ('1dd38c64-9cbc-4e1e-b605-3f882efd0f6c', 'usr_std_01', 'section_prg301_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-12-03T06:57:12.400Z'),
    ('fd147cc4-e1e0-4f4a-883e-a289a0aafca6', 'usr_std_01', 'section_oop202_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-12-03T06:57:15.929Z'),
    ('e78c5670-7afd-46d1-8fe4-d04e7e5fd878', 'usr_std_01', 'section_sys101_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-12-03T06:57:17.693Z'),
    ('844a7222-7128-4abd-a81e-fe1b71057b78', 'usr_std_01', 'section_sys101_2026_27_a', 'ENROLLMENT_CREATED', 'usr_std_01', '{"targetId":"usr_std_01"}', '2026-12-03T06:57:18.426Z')
ON CONFLICT DO NOTHING;

-- Table: courses (3 rows)
INSERT INTO "courses" ("id", "code", "title", "language", "semester", "faculty_id", "max_seats", "created_at", "updated_at") VALUES
    ('course_prg301', 'PRG301', 'Advanced Python & Algorithmic Design', 'python', 'Odd 2026-27', 'usr_fac_01', 60, '2026-12-03T06:52:12.483Z', '2026-12-03T06:52:12.483Z'),
    ('course_oop202', 'OOP202', 'Enterprise Systems & Java Architecture', 'java', 'Odd 2026-27', 'usr_coord_01', 60, '2026-12-03T06:52:12.484Z', '2026-12-03T06:52:12.484Z'),
    ('course_sys101', 'SYS101', 'Systems Programming & Operating Engines', 'cpp', 'Odd 2026-27', 'usr_lab_01', 60, '2026-12-03T06:52:12.484Z', '2026-12-03T06:52:12.484Z')
ON CONFLICT DO NOTHING;

-- Table: enrollments (9 rows)
INSERT INTO "enrollments" ("id", "student_id", "course_id", "status", "enrolled_at") VALUES
    ('enroll_demo-student_course_prg301', 'demo-student', 'course_prg301', 'ACTIVE', '2026-12-04T09:56:46.752Z'),
    ('enroll_demo-student_course_oop202', 'demo-student', 'course_oop202', 'ACTIVE', '2026-12-04T09:56:46.753Z'),
    ('enroll_demo-student_course_sys101', 'demo-student', 'course_sys101', 'ACTIVE', '2026-12-04T09:56:46.754Z'),
    ('enroll_usr_std_01_course_prg301', 'usr_std_01', 'course_prg301', 'ACTIVE', '2026-12-04T09:56:46.754Z'),
    ('enroll_usr_std_01_course_oop202', 'usr_std_01', 'course_oop202', 'ACTIVE', '2026-12-04T09:56:46.755Z'),
    ('enroll_usr_std_01_course_sys101', 'usr_std_01', 'course_sys101', 'ACTIVE', '2026-12-04T09:56:46.756Z'),
    ('enroll_portal-usr_exam_ctrl_01_course_prg301', 'portal-usr_exam_ctrl_01', 'course_prg301', 'ACTIVE', '2026-12-04T09:56:46.756Z'),
    ('enroll_portal-usr_exam_ctrl_01_course_oop202', 'portal-usr_exam_ctrl_01', 'course_oop202', 'ACTIVE', '2026-12-04T09:56:46.757Z'),
    ('enroll_portal-usr_exam_ctrl_01_course_sys101', 'portal-usr_exam_ctrl_01', 'course_sys101', 'ACTIVE', '2026-12-04T09:56:46.758Z')
ON CONFLICT DO NOTHING;

-- Table: assessments (7 rows)
INSERT INTO "assessments" ("id", "course_id", "created_by", "title", "assessment_type", "creation_mode", "topic_tags", "problem_statement", "starter_code", "total_marks", "logic_weight_pct", "quality_weight_pct", "duration_minutes", "strict_tab_lock", "is_published", "created_at", "updated_at") VALUES
    ('asmt_prg301_demo', 'course_prg301', 'usr_fac_01', 'Lab Assessment 1: Array Range Sum', 'LAB_TEST', 'MANUAL', 'Arrays,Prefix Sums', E'## Array Range Sum\n\nRead `N` followed by `N` space-separated integers from standard input and print their sum.\n\n### Example\nInput:\n```\n5\n10 20 30 40 50\n```\nOutput:\n```\n150\n```', E'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    n = int(data[0])\n    nums = list(map(int, data[1:n+1]))\n    print(sum(nums))\n\nif __name__ == "__main__":\n    solve()\n', 100, 70, 30, 60, 1, 1, '2026-12-04T09:56:46.758Z', '2026-12-04T09:56:46.758Z'),
    ('b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'course_prg301', 'usr_fac_01', 'ssss - MEDIUM Challenge', 'LAB_TEST', 'AI_TOPIC', 'ssss', E'## Problem: ssss\n\nImplement a solution demonstrating your understanding of **ssss**.\n\n### Requirements:\n- Solve the problem efficiently\n- Handle edge cases\n- Write clean, documented code\n\n### Constraints:\n- Time Limit: 2000ms\n- Memory Limit: 256MB', E'def solve():\n    # Your solution here\n    pass\n\nif __name__ == "__main__":\n    solve()', 100, 70, 30, 60, 1, 1, '2026-12-04T10:59:57.633Z', '2026-12-04T10:59:57.633Z'),
    ('asmt_prg301_recur', 'course_prg301', 'usr_fac_01', 'Lab Assessment 2: Recursive Fibonacci Check', 'LAB_TEST', 'MANUAL', 'Recursion,Dynamic Programming', E'## Fibonacci N-th Term\n\nGiven an integer `N` (`0 <= N <= 30`), print the N-th Fibonacci number where `F(0) = 0`, `F(1) = 1`.\n\n### Example\nInput:\n```\n7\n```\nOutput:\n```\n13\n```', E'import sys\n\ndef fib(n: int) -> int:\n    if n <= 1:\n        return n\n    a, b = 0, 1\n    for _ in range(2, n + 1):\n        a, b = b, a + b\n    return b\n\ndef solve():\n    raw = sys.stdin.read().strip()\n    if not raw:\n        return\n    print(fib(int(raw)))\n\nif __name__ == "__main__":\n    solve()\n', 100, 70, 30, 45, 1, 1, '2026-12-04T13:02:30.121Z', '2026-12-04T13:02:30.121Z'),
    ('asmt_oop202_demo', 'course_oop202', 'usr_coord_01', 'Java Enterprise Ledger Evaluation', 'LAB_TEST', 'MANUAL', 'Concurrency,Collections', E'## Bank Ledger Processor\n\nProcess `DEPOSIT X` and `WITHDRAW X` commands until `END` and print the final balance.', 'import java.util.*' || chr(59) || E'\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in)' || chr(59) || E'\n        long b = s.nextLong()' || chr(59) || E'\n        while (s.hasNext()) {\n            String op = s.next()' || chr(59) || E'\n            if (op.equals("END")) break' || chr(59) || E'\n            long n = s.nextLong()' || chr(59) || E'\n            b = op.equals("DEPOSIT") ? b + n : b - n' || chr(59) || E'\n        }\n        System.out.println(b)' || chr(59) || E'\n    }\n}\n', 100, 70, 30, 60, 1, 1, '2026-12-04T13:02:30.123Z', '2026-12-04T13:02:30.123Z'),
    ('002fbaa1-faf5-4ff1-80bb-30cf7045d412', 'course_prg301', 'usr_fac_01', 'Dynamic Programming: Maximum Non-Adjacent Subsequence Sum (MEDIUM)', 'LAB_TEST', 'AI_TOPIC', '', E'## Dynamic Programming: Maximum Non-Adjacent Subsequence Sum (MEDIUM)\n\nGiven an array of `N` integers, determine the maximum possible sum of a subsequence such that no two chosen elements are adjacent.\n\n### Input Format\nLine 1: Integer `N`.\nLine 2: `N` space-separated integers `A[0..N-1]`.\n\n### Output Format\nPrint a single integer representing the maximum non-adjacent sum.\n\n### Constraints\n- `1 <= N <= 10^5`\n- `0 <= A[i] <= 10^4`\n- Expected Complexity: `O(N)` time, `O(1)` auxiliary space\n\n### Faculty Syllabus Focus & Constraints\n- O(N) space', E'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Implement your solution\n\nif __name__ == "__main__":\n    solve()\n', 100, 70, 30, 60, 1, 1, '2026-12-04T17:42:08.334Z', '2026-12-04T17:42:08.334Z'),
    ('e96b3544-305f-48b7-883a-f557393e5b64', 'course_oop202', 'usr_fac_01', 'Manual Upload: Square Sum Check', 'LAB_TEST', 'MANUAL', '', 'Print N*N for given N', E'import sys\nprint(int(sys.stdin.read().strip())**2)', 100, 70, 30, 45, 1, 1, '2026-12-04T17:42:08.345Z', '2026-12-04T17:42:08.345Z'),
    ('3015785f-c32e-4c37-a05a-660fb0d24b79', 'course_oop202', 'usr_fac_01', 'TEST JAVA', 'LAB_TEST', 'AI_TOPIC', 'Dynamic Programming', E'## Dynamic Programming: Maximum Non-Adjacent Subsequence Sum (MEDIUM)\n\nGiven an array of `N` integers, determine the maximum possible sum of a subsequence such that no two chosen elements are adjacent.\n\n### Input Format\nLine 1: Integer `N`.\nLine 2: `N` space-separated integers `A[0..N-1]`.\n\n### Output Format\nPrint a single integer representing the maximum non-adjacent sum.\n\n### Constraints\n- `1 <= N <= 10^5`\n- `0 <= A[i] <= 10^4`\n- Expected Complexity: `O(N)` time, `O(1)` auxiliary space', 'import java.util.*' || chr(59) || E'\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in)' || chr(59) || E'\n        // Read input and solve\n    }\n}\n', 100, 70, 30, 60, 1, 1, '2026-12-04T17:44:36.036Z', '2026-12-04T17:44:36.036Z')
ON CONFLICT DO NOTHING;

-- Table: assessment_test_cases (20 rows)
INSERT INTO "assessment_test_cases" ("id", "assessment_id", "input_data", "expected_output", "is_hidden", "marks_weight") VALUES
    ('asmt_prg301_demo_tc1', 'asmt_prg301_demo', E'5\n10 20 30 40 50', '150', 0, 1),
    ('asmt_prg301_demo_tc2', 'asmt_prg301_demo', E'4\n1 2 3 4', '10', 1, 1),
    ('55b9e963-ced0-49e1-af50-700ae9653580', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'Sample Input 1', 'Sample Output 1', 0, 1),
    ('4ab81c29-f79e-4da3-b444-394106b688d7', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'Sample Input 2', 'Sample Output 2', 1, 1),
    ('cd4d2611-bfd5-4efb-8f06-088d5575199b', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'Sample Input 3', 'Sample Output 3', 1, 1),
    ('c5eb6fb4-5dfb-444b-9509-ff1cdfc9d394', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'Sample Input 4', 'Sample Output 4', 1, 1),
    ('7d57aecf-2709-4058-bd15-134267754c80', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'Sample Input 5', 'Sample Output 5', 1, 1),
    ('asmt_prg301_recur_tc1', 'asmt_prg301_recur', '7', '13', 0, 1),
    ('asmt_prg301_recur_tc2', 'asmt_prg301_recur', '10', '55', 1, 1),
    ('asmt_oop202_demo_tc1', 'asmt_oop202_demo', E'1000\nDEPOSIT 250\nWITHDRAW 100\nEND', '1150', 0, 1),
    ('54d0d1dd-85e6-4fd4-a78b-2349b86135e1', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', E'5\n3 2 7 10 1', '13', 0, 1),
    ('3b893620-cdce-47f0-90a2-07a78ff623e4', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', E'4\n5 5 10 100', '105', 0, 1),
    ('30b9e64b-82d3-4b14-b193-267a2b904bae', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', E'1\n9', '9', 1, 2),
    ('a2879d72-d934-4d69-b1b4-68bd7483be4c', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', E'6\n4 1 1 4 2 1', '9', 1, 2),
    ('68ab8c46-dc53-4894-bf21-b636e56b6472', 'e96b3544-305f-48b7-883a-f557393e5b64', '5', '25', 0, 1),
    ('3c8421e6-cd03-49ca-ba10-f40fbecb4aac', 'e96b3544-305f-48b7-883a-f557393e5b64', '9', '81', 1, 2),
    ('14ba749a-0b2f-41c4-a891-325f79d7ae8b', '3015785f-c32e-4c37-a05a-660fb0d24b79', E'5\n3 2 7 10 1', '13', 0, 1),
    ('d01b17b8-2e7e-4714-8142-01af75e494f2', '3015785f-c32e-4c37-a05a-660fb0d24b79', E'4\n5 5 10 100', '105', 0, 1),
    ('ff6a6bac-79f4-43a1-8f8b-290a9cbdb9bd', '3015785f-c32e-4c37-a05a-660fb0d24b79', E'1\n9', '9', 1, 2),
    ('86671101-5f1e-4fb9-9765-355e709e06bb', '3015785f-c32e-4c37-a05a-660fb0d24b79', E'6\n4 1 1 4 2 1', '9', 1, 2)
ON CONFLICT DO NOTHING;

-- Table: student_attempts (13 rows)
INSERT INTO "student_attempts" ("id", "assessment_id", "student_id", "status", "started_at", "remaining_seconds", "current_code", "violation_reason", "appeal_reason", "appeal_status", "created_at", "updated_at", "reg_no", "system_no") VALUES
    ('c5a28a8d-4d35-44a5-ac05-e8ab3ea6618f', 'asmt_prg301_demo', 'demo-student', 'GRADED', '2026-12-04T09:57:35.975Z', 3600, E'import sys\ndata = sys.stdin.read().split()\nn = int(data[0])\nprint(sum(map(int, data[1:n+1])))', NULL, NULL, 'NONE', '2026-12-04T09:57:35.975Z', '2026-12-04T09:57:38.255Z', NULL, NULL),
    ('e0402b15-6f1c-434f-ba6c-94ca72f83037', 'asmt_prg301_recur', 'demo-student', 'GRADED', '2026-12-04T13:02:56.201Z', 2700, E'import sys\ndef fib(n):\n    a,b=0,1\n    for _ in range(n): a,b=b,a+b\n    return a\nprint(fib(int(sys.stdin.read().strip())))', NULL, NULL, 'NONE', '2026-12-04T13:02:56.201Z', '2026-12-04T13:02:56.827Z', '1CU23CS001', 'PC-10'),
    ('234171bf-c082-4aaf-8219-83c2f6eab27c', 'asmt_oop202_demo', 'usr_std_01', 'GRADED', '2026-12-04T13:56:23.508Z', 3600, 'import java.util.*' || chr(59) || E'\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in)' || chr(59) || E'\n        long b = s.nextLong()' || chr(59) || E'\n        while (s.hasNext()) {\n            String op = s.next()' || chr(59) || E'\n            if (op.equals("END")) break' || chr(59) || E'\n            long n = s.nextLong()' || chr(59) || E'\n            b = op.equals("DEPOSIT") ? b + n : b - n' || chr(59) || E'\n        }\n        System.out.println(b)' || chr(59) || E'\n    }\n}\n', NULL, NULL, 'NONE', '2026-12-04T13:56:23.508Z', '2026-12-04T13:56:30.576Z', '24MCA003', 'PC-01'),
    ('bdb293c6-3bc6-4572-aa01-7d33454ea312', 'asmt_prg301_recur', 'usr_std_01', 'IN_PROGRESS', '2026-12-04T14:01:43.219Z', 2700, E'import sys\n\ndef fib(n: int) -> int:\n    if n <= 1:\n        return n\n    a, b = 0, 1\n    for _ in range(2, n + 1):\n        a, b = b, a + b\n    return b\n\ndef solve():\n    raw = sys.stdin.read().strip()\n    if not raw:\n        return\n    print(fib(int(raw)))\n\nif __name__ == "__main__":\n    solve()\n', NULL, NULL, 'NONE', '2026-12-04T14:01:43.219Z', '2026-12-04T14:03:00.096Z', '25PG00000', 'PC-01'),
    ('3d3c3a3f-26d9-4cc2-9e14-3438da70dc50', '3015785f-c32e-4c37-a05a-660fb0d24b79', 'usr_std_01', 'GRADED', '2026-12-04T17:44:58.541Z', 3600, 'import java.util.*' || chr(59) || E'\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in)' || chr(59) || E'\n        \n        if (!sc.hasNextInt()) return' || chr(59) || E'\n        int n = sc.nextInt()' || chr(59) || E'\n        \n        if (n == 0) {\n            System.out.println(0)' || chr(59) || E'\n            return' || chr(59) || E'\n        }\n        \n        // Use long to prevent integer overflow (N <= 10^5, A[i] <= 10^4 -> max sum <= 10^9, safe for int, but long is safer)\n        long prev2 = 0' || chr(59) || E' // Max sum up to index i - 2\n        long prev1 = sc.nextLong()' || chr(59) || E' // Max sum up to index i - 1\n        \n        for (int i = 1' || chr(59) || ' i < n' || chr(59) || E' i++) {\n            long currentVal = sc.nextLong()' || chr(59) || E'\n            \n            // Either include current element (currentVal + prev2) or exclude it (prev1)\n            long currentMax = Math.max(prev1, currentVal + prev2)' || chr(59) || E'\n            \n            // Shift states forward\n            prev2 = prev1' || chr(59) || E'\n            prev1 = currentMax' || chr(59) || E'\n        }\n        \n        System.out.println(prev1)' || chr(59) || E'\n        sc.close()' || chr(59) || E'\n    }\n}', NULL, NULL, 'NONE', '2026-12-04T17:44:58.541Z', '2026-12-04T17:46:20.785Z', '00000086', 'PC-01'),
    ('3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'e96b3544-305f-48b7-883a-f557393e5b64', 'usr_std_01', 'TERMINATED_VIOLATION', '2026-12-04T17:47:47.002Z', 2465, 'import java.util.*' || chr(59) || E'\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in)' || chr(59) || E'\n        // Write your Java 21 solution here\n    }\n}\n', 'Tab Switch Detected (document became hidden)', 'FFEEEEEEEEEEEEEEEEE', 'NONE', '2026-12-04T17:47:47.002Z', '2026-12-05T05:40:16.810Z', '25PG00119', 'PC-15'),
    ('1de50dc6-fd68-46a3-8e47-2dfbddb1424d', 'asmt_oop202_demo', 'demo-student', 'IN_PROGRESS', '2026-12-04T18:01:12.295Z', 2644, 'public class Main { public static void main(String[] args) { System.out.println(1150)' || chr(59) || ' } }', 'Tab Switch Detected', 'Accidental Alt+Tab', 'APPROVED', '2026-12-04T18:01:12.295Z', '2026-12-04T18:10:02.534Z', '24MCA002', 'PC-01'),
    ('23e8f6eb-39ab-411b-9da4-25238e544580', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', 'usr_std_01', 'GRADED', '2026-12-04T18:03:11.502Z', 3598, E'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Implement your solution\n\nif __name__ == "__main__":\n    solve()\n', NULL, NULL, 'NONE', '2026-12-04T18:03:11.502Z', '2026-12-05T11:05:35.461Z', '24MCA003', 'PC-01'),
    ('6bf9f856-8a91-4ce2-8713-279bf9acf7c5', '3015785f-c32e-4c37-a05a-660fb0d24b79', 'demo-student', 'IN_PROGRESS', '2026-12-04T18:10:02.484Z', 3600, 'import java.util.*' || chr(59) || E'\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in)' || chr(59) || E'\n        // Read input and solve\n    }\n}\n', NULL, NULL, 'NONE', '2026-12-04T18:10:02.484Z', '2026-12-04T18:10:02.484Z', '24MCA002', 'PC-01'),
    ('cf956f92-49f2-43a8-9287-d1c98fd868a3', 'e96b3544-305f-48b7-883a-f557393e5b64', 'demo-student', 'IN_PROGRESS', '2026-12-04T18:10:02.501Z', 2700, E'import sys\nprint(int(sys.stdin.read().strip())**2)', NULL, NULL, 'NONE', '2026-12-04T18:10:02.501Z', '2026-12-04T18:10:02.501Z', '24MCA002', 'PC-01'),
    ('b7945476-6918-445b-bef8-5eaf7b0188dd', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', 'demo-student', 'IN_PROGRESS', '2026-12-04T18:10:02.519Z', 3600, E'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Implement your solution\n\nif __name__ == "__main__":\n    solve()\n', NULL, NULL, 'NONE', '2026-12-04T18:10:02.519Z', '2026-12-04T18:10:02.519Z', '24MCA002', 'PC-01'),
    ('88c1a3e0-f18f-4077-8016-fd251a1d428a', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'demo-student', 'IN_PROGRESS', '2026-12-04T18:10:02.556Z', 3600, E'def solve():\n    # Your solution here\n    pass\n\nif __name__ == "__main__":\n    solve()', NULL, NULL, 'NONE', '2026-12-04T18:10:02.556Z', '2026-12-04T18:10:02.556Z', '24MCA002', 'PC-01'),
    ('941c81b0-dd0b-4a2b-89a6-a2f9b6031ff8', 'b17e2798-bad7-4a23-b601-5c88e8db5cd6', 'usr_std_01', 'TERMINATED_VIOLATION', '2026-12-05T11:01:20.902Z', 3591, E'def solve():\n    # Your solution here\n    pass\n\nif __name__ == "__main__":\n    solve()B', 'Window Focus Loss / Tab Switch Detected', 'SIR JANA DO', 'PENDING', '2026-12-05T11:01:20.902Z', '2026-12-05T11:01:48.338Z', '25PG000013', 'PC-18')
ON CONFLICT DO NOTHING;

-- Table: proctor_audit_logs (12 rows)
INSERT INTO "proctor_audit_logs" ("id", "attempt_id", "event_type", "actor_id", "notes", "created_at") VALUES
    ('19d38ce5-b21a-4256-b770-4b928700c250', '1de50dc6-fd68-46a3-8e47-2dfbddb1424d', 'TAB_SWITCH', NULL, 'Auto-terminated: Tab Switch Detected', '2026-12-04T18:01:12.305Z'),
    ('56761e59-12b8-4a3b-96f8-dcb1d826bd0f', '1de50dc6-fd68-46a3-8e47-2dfbddb1424d', 'FACULTY_RESUME', 'usr_fac_01', 'Faculty proctor granted permission to resume test', '2026-12-04T18:01:12.331Z'),
    ('e5f76716-82e4-4bc4-a3ed-876a182833e2', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'WINDOW_BLUR', NULL, 'Auto-terminated: Window Focus Loss / Tab Switch Detected', '2026-12-04T18:11:11.414Z'),
    ('76a03ade-dae3-4ee3-b115-64fa17a36fe9', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'FACULTY_RESUME', 'usr_fac_01', 'Faculty proctor granted permission to resume test', '2026-12-04T18:16:28.103Z'),
    ('aaa0915e-7d23-4420-899c-9201f646bb8a', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'WINDOW_BLUR', NULL, 'Auto-terminated: Window Focus Loss / Tab Switch Detected', '2026-12-05T05:32:46.861Z'),
    ('17ffc317-7c58-4af4-a8c2-69a9aaa8dcaf', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'FACULTY_RESUME', 'usr_fac_01', 'Faculty proctor granted permission to resume test', '2026-12-05T05:33:54.495Z'),
    ('cd203264-c7f7-4829-82a8-1b9ea8beab9a', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'WINDOW_BLUR', NULL, 'Auto-terminated: Window Focus Loss / Tab Switch Detected', '2026-12-05T05:35:50.942Z'),
    ('87b7f900-6533-4f0f-b8f9-6f1226bee1ef', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'FACULTY_RESUME', 'usr_fac_01', 'Faculty proctor granted permission to resume test', '2026-12-05T05:37:24.084Z'),
    ('8b8f9002-6e04-4936-8c08-af09fb9c2071', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'WINDOW_BLUR', NULL, 'Auto-terminated: Window Focus Loss / Tab Switch Detected', '2026-12-05T05:37:41.769Z'),
    ('bf9443ea-0da7-47c9-8799-4fce84b0b40c', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'FACULTY_RESUME', 'usr_fac_01', 'Faculty proctor granted permission to resume test', '2026-12-05T05:38:16.179Z'),
    ('b14d9a03-f1c0-4ee1-99da-091c7d495399', '3bbe5d15-b9f4-413c-93fa-924aae113bf8', 'TAB_SWITCH', NULL, 'Auto-terminated: Tab Switch Detected (document became hidden)', '2026-12-05T05:40:16.810Z'),
    ('9609ad17-57ce-49e2-9153-a834c6d09e5c', '941c81b0-dd0b-4a2b-89a6-a2f9b6031ff8', 'WINDOW_BLUR', NULL, 'Auto-terminated: Window Focus Loss / Tab Switch Detected', '2026-12-05T11:01:30.203Z')
ON CONFLICT DO NOTHING;

-- Table: gradebook_records (5 rows)
INSERT INTO "gradebook_records" ("id", "attempt_id", "student_id", "assessment_id", "auto_logic_marks", "auto_quality_marks", "auto_total_marks", "faculty_override_marks", "final_marks", "re_eval_requested", "student_dispute_note", "faculty_override_reason", "overridden_by", "overridden_at", "created_at", "updated_at", "passed_cases", "total_cases", "quality_score", "reg_no", "system_no", "submitted_at") VALUES
    ('592a0973-5dc9-43ef-8cc3-44ef9df0c276', 'c5a28a8d-4d35-44a5-ac05-e8ab3ea6618f', 'demo-student', 'asmt_prg301_demo', 70, 25.5, 95.5, NULL, 95.5, 0, NULL, NULL, NULL, NULL, '2026-12-04T09:57:38.255Z', '2026-12-04T09:57:38.255Z', 0, 0, 0, NULL, NULL, NULL),
    ('2b48c607-13be-40fe-96f1-cccddf9b7268', 'e0402b15-6f1c-434f-ba6c-94ca72f83037', 'demo-student', 'asmt_prg301_recur', 70, 26.215384615384615, 96.21538461538461, NULL, 96.21538461538461, 1, 'Requesting partial modularity check on helper function structure.', NULL, NULL, NULL, '2026-12-04T13:02:56.827Z', '2026-12-04T13:02:56.840Z', 2, 2, 87, '1CU23CS001', 'PC-10', '2026-12-04T13:02:56.827Z'),
    ('e99a62c3-48e4-4aec-99ad-14cd6b2a27bb', '234171bf-c082-4aaf-8219-83c2f6eab27c', 'usr_std_01', 'asmt_oop202_demo', 0, 26.319512195121952, 26.319512195121952, NULL, 26.319512195121952, 1, 'retestzjxhchohdpaw ueoG UGHOSJ/EH', NULL, NULL, NULL, '2026-12-04T13:56:30.576Z', '2026-12-04T17:43:37.621Z', 0, 1, 88, '24MCA003', 'PC-01', '2026-12-04T13:56:30.576Z'),
    ('69da13b4-dd9b-48c7-902a-38502acea3ba', '3d3c3a3f-26d9-4cc2-9e14-3438da70dc50', 'usr_std_01', '3015785f-c32e-4c37-a05a-660fb0d24b79', 0, 30, 30, NULL, 30, 1, 'JAVVVVVVVVVVVVVVVVVVVVVVVVVVA', NULL, NULL, NULL, '2026-12-04T17:46:20.785Z', '2026-12-04T17:46:39.963Z', 0, 4, 100, '00000086', 'PC-01', '2026-12-04T17:46:20.785Z'),
    ('932f372d-43a3-4190-81b4-14a610301c09', '23e8f6eb-39ab-411b-9da4-25238e544580', 'usr_std_01', '002fbaa1-faf5-4ff1-80bb-30cf7045d412', 0, 29.41578947368421, 29.41578947368421, NULL, 29.41578947368421, 0, NULL, NULL, NULL, NULL, '2026-12-05T11:05:35.461Z', '2026-12-05T11:05:35.461Z', 0, 4, 98, '24MCA003', 'PC-01', '2026-12-05T11:05:35.461Z')
ON CONFLICT DO NOTHING;

-- Table: practice_projects (1 rows)
INSERT INTO "practice_projects" ("id", "user_id", "project_name", "subject_code", "subject_name", "topic", "language", "language_label", "files_json", "updated_at") VALUES
    ('proj_1796446826157', 'usr_std_01', 'test 1Arrays & Prefix Sums Sandbox', 'PRG301', 'Advanced Python & Algorithmic Design', 'Arrays & Prefix Sums', 'python', 'Python 3.12', E'[{"name":"main.py","content":"# Chanakya University - Multi-Language Python 3.12 Sandbox\\nname = input(\\"Enter your name: \\")\\nprint(f\\"Hello, {name}! Welcome to Chanakya University Coding Arena.\\")\\n\\nnum = int(input(\\"Enter a number to calculate its square: \\"))\\nprint(f\\"The square of {num} is: {num * num}\\")\\n\\nprint(\\"Counting down:\\")\\nfor i in range(num, 0, -1):\\n    print(f\\"T-minus {i}...\\")\\nprint(\\"Liftoff! Practice any Python logic freely here.\\")\\n"}]', '2026-12-05T05:00:26.212Z')
ON CONFLICT DO NOTHING;

-- Table: drafts (6 rows)
INSERT INTO "drafts" ("id", "user_id", "semester", "subject_code", "problem_id", "language", "code", "version", "updated_at") VALUES
    ('5f8c6432-afbd-410f-9f11-1a16ae226299', 'usr_std_01', '2026', 'PRG301', '', 'python', E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', 27, '2026-12-05T11:03:27.148Z'),
    ('38ac9055-56ac-40cd-902d-849f6909204a', 'usr_fac_01', '2026', 'PRG301', '', 'python', E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', 5, '2026-12-06T10:24:11.540Z'),
    ('d13be0e6-3bdc-4e5a-bace-a475b24655ac', 'usr_std_01', '2026', 'SYS101', '', 'cpp', E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', 1, '2026-12-04T09:12:33.024Z'),
    ('6aadb915-c2ca-4043-a783-f99e982e6c3a', 'usr_std_01', '2026', 'OOP202', '', 'java', E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', 1, '2026-12-04T10:16:29.817Z'),
    ('4f39e055-8a99-44b5-9cb9-a3fb0cf29e03', 'usr_fac_01', '2026', 'OOP202', '', 'java', E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', 1, '2026-12-04T10:51:19.320Z'),
    ('956b4130-47d2-4871-afee-eebd1863ed13', 'usr_std_01', '2026', 'PRG301', 'prob_101', 'python', E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', 17, '2026-12-06T10:24:03.105Z')
ON CONFLICT DO NOTHING;

-- Table: draft_versions (52 rows)
INSERT INTO "draft_versions" ("id", "draft_id", "version", "code", "saved_at") VALUES
    ('18f17824-8981-4b6b-ba7a-f1d40a747923', '5f8c6432-afbd-410f-9f11-1a16ae226299', 1, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-11-17T06:33:28.393Z'),
    ('8981ed36-dfa6-4a6c-933e-de72d7bf0f9c', '5f8c6432-afbd-410f-9f11-1a16ae226299', 2, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-11-17T06:33:51.850Z'),
    ('6ed619d5-6aa2-40af-91fd-17e5060e81f3', '5f8c6432-afbd-410f-9f11-1a16ae226299', 3, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-11-17T06:34:48.576Z'),
    ('5d77616b-0919-4691-af93-58abf4968085', '5f8c6432-afbd-410f-9f11-1a16ae226299', 4, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-11-20T05:37:14.951Z'),
    ('d225182f-64d0-48b0-b733-3d452880b40c', '38ac9055-56ac-40cd-902d-849f6909204a', 1, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-12-02T08:52:48.795Z'),
    ('10610620-fe0b-45b3-94d1-4717b987092d', '5f8c6432-afbd-410f-9f11-1a16ae226299', 5, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-02T08:54:31.317Z'),
    ('11938e9d-2bef-4ea0-9583-d54e80afa62a', '5f8c6432-afbd-410f-9f11-1a16ae226299', 6, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-02T08:54:51.730Z'),
    ('d9bf08d8-616e-4745-9f65-91eddbdad3c4', '5f8c6432-afbd-410f-9f11-1a16ae226299', 7, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-03T05:44:39.146Z'),
    ('4f27c662-8893-43f9-9bbe-860258bf560f', '5f8c6432-afbd-410f-9f11-1a16ae226299', 8, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-03T05:45:49.471Z'),
    ('e58b502e-e7a7-4fd3-b5ee-a26ad07055a9', '5f8c6432-afbd-410f-9f11-1a16ae226299', 9, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-03T05:54:41.424Z'),
    ('67d0c792-2821-4afa-87a2-6fd2d69b66f7', '38ac9055-56ac-40cd-902d-849f6909204a', 2, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-12-03T06:56:16.919Z'),
    ('b414ac67-4fa2-4509-8eab-0935da1b45e8', '5f8c6432-afbd-410f-9f11-1a16ae226299', 10, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-03T06:57:26.016Z'),
    ('70a806db-8d27-4e57-b930-97a8f04b1019', '5f8c6432-afbd-410f-9f11-1a16ae226299', 11, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T09:07:02.442Z'),
    ('a420f2d7-76c9-4a43-bc4a-658cbd37c19e', 'd13be0e6-3bdc-4e5a-bace-a475b24655ac', 1, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T09:12:33.029Z'),
    ('d90f45b7-75c8-42a6-a403-bf6918b9b98b', '5f8c6432-afbd-410f-9f11-1a16ae226299', 12, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T09:14:08.272Z'),
    ('67cdc6bd-534f-4d65-bf70-3c91efa4a1d3', '5f8c6432-afbd-410f-9f11-1a16ae226299', 13, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T10:16:10.581Z'),
    ('4c19fd05-6461-42c0-a000-00a512c1e355', '6aadb915-c2ca-4043-a783-f99e982e6c3a', 1, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T10:16:29.824Z'),
    ('0ffc8a76-472e-4eac-8062-5c9101248e5d', '5f8c6432-afbd-410f-9f11-1a16ae226299', 14, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T10:33:23.586Z'),
    ('92dc1340-5e62-4135-9f8c-e38bafce8a2a', '4f39e055-8a99-44b5-9cb9-a3fb0cf29e03', 1, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T10:51:19.320Z'),
    ('71e273a4-3930-469c-8ee4-9ea3a86c31fc', '5f8c6432-afbd-410f-9f11-1a16ae226299', 15, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T11:00:31.358Z'),
    ('319d9e5e-cc84-407d-9145-ff30c15aae1f', '5f8c6432-afbd-410f-9f11-1a16ae226299', 16, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T11:01:31.419Z'),
    ('09a7ecbf-60df-484c-b8b0-7943ab2c5b0d', '5f8c6432-afbd-410f-9f11-1a16ae226299', 17, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T11:01:57.099Z'),
    ('2367ad94-2297-43ca-8f12-e69248546274', '5f8c6432-afbd-410f-9f11-1a16ae226299', 18, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T11:06:56.020Z'),
    ('abeb5997-3a4d-4b47-bb6b-bea3a23a9e6b', '5f8c6432-afbd-410f-9f11-1a16ae226299', 19, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T12:28:14.884Z'),
    ('dc5cc563-2ac9-4790-899e-dda8338dba42', '956b4130-47d2-4871-afee-eebd1863ed13', 1, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:06:08.432Z'),
    ('eff1595a-4f67-4466-b8a0-b91545575be8', '5f8c6432-afbd-410f-9f11-1a16ae226299', 20, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T13:06:30.965Z'),
    ('8ef3846d-d169-4a9d-bd40-efa65d6e0c59', '956b4130-47d2-4871-afee-eebd1863ed13', 2, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:06:35.679Z'),
    ('fbc1fc8a-db2d-4897-8774-938b026fd6a5', '5f8c6432-afbd-410f-9f11-1a16ae226299', 21, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T13:06:45.544Z'),
    ('96535c26-ea8d-43e8-902c-25ee85e80c79', '956b4130-47d2-4871-afee-eebd1863ed13', 3, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:46:20.630Z'),
    ('d0285172-fd16-4d12-b9fc-1e831a01fafd', '956b4130-47d2-4871-afee-eebd1863ed13', 4, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:47:01.742Z'),
    ('cc26e477-8055-4d26-8aea-abe47b1af925', '956b4130-47d2-4871-afee-eebd1863ed13', 5, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:54:43.288Z'),
    ('bb8a9551-c547-4ac1-97ab-c0cdc5ce0bbb', '956b4130-47d2-4871-afee-eebd1863ed13', 6, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:55:25.291Z'),
    ('6a497e54-3e82-4317-b690-ce88b85281fd', '956b4130-47d2-4871-afee-eebd1863ed13', 7, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:56:41.439Z'),
    ('0bc83c23-bb40-4c4a-98ac-c025c15cb391', '956b4130-47d2-4871-afee-eebd1863ed13', 8, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:59:41.297Z'),
    ('44017ea8-dc7f-467b-b370-803f71101ee5', '956b4130-47d2-4871-afee-eebd1863ed13', 9, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T13:59:41.299Z'),
    ('053f9bd8-3660-4b5e-83df-ace1a75ac3cb', '956b4130-47d2-4871-afee-eebd1863ed13', 10, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T14:00:41.691Z'),
    ('56beb0a3-e15b-45e3-b748-84e1d58a1ed7', '5f8c6432-afbd-410f-9f11-1a16ae226299', 22, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-04T14:00:47.986Z'),
    ('5971f354-a8ac-4194-bb87-81d51001ab1c', '956b4130-47d2-4871-afee-eebd1863ed13', 11, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T14:03:23.648Z'),
    ('15a7d39b-3cfc-4f21-bfc1-7133aa934552', '38ac9055-56ac-40cd-902d-849f6909204a', 3, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-12-04T14:04:17.764Z'),
    ('7f06a38c-3ffe-4a49-82f6-b4d2ab23419b', '956b4130-47d2-4871-afee-eebd1863ed13', 12, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-04T14:04:33.683Z'),
    ('be80484f-d9d7-4fa1-a55b-20ca53fdef6b', '38ac9055-56ac-40cd-902d-849f6909204a', 4, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-12-04T14:04:38.645Z'),
    ('a8f44da9-ef57-477e-8cda-f1114880f7b2', '956b4130-47d2-4871-afee-eebd1863ed13', 13, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-05T04:52:14.360Z'),
    ('55018fff-6b64-452e-8be2-783512c15b9d', '5f8c6432-afbd-410f-9f11-1a16ae226299', 23, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-05T04:52:23.056Z'),
    ('c845bd6c-36ab-4607-a3d9-85cb9511877c', '5f8c6432-afbd-410f-9f11-1a16ae226299', 24, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-05T04:57:49.759Z'),
    ('7807fbde-46bb-4d61-99b4-04511ee62be8', '5f8c6432-afbd-410f-9f11-1a16ae226299', 25, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-05T04:58:55.938Z'),
    ('502914a7-3739-4dfb-8b92-76d8ae04e840', '956b4130-47d2-4871-afee-eebd1863ed13', 14, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-05T04:59:15.005Z'),
    ('785c0cca-087b-4e9b-abf9-8e643d689467', '956b4130-47d2-4871-afee-eebd1863ed13', 15, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-05T05:00:40.095Z'),
    ('8d923dfa-966a-4e85-b83c-b7e73d0944e5', '5f8c6432-afbd-410f-9f11-1a16ae226299', 26, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-05T05:31:55.125Z'),
    ('c20c6867-d94c-4052-911c-577c308438f1', '956b4130-47d2-4871-afee-eebd1863ed13', 16, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-05T11:02:55.664Z'),
    ('a421ab8d-2224-4cf2-8ee2-fbc530eba97e', '5f8c6432-afbd-410f-9f11-1a16ae226299', 27, E'import sys\n\ndef solve():\n    # Read all input from standard input for fast I/O\n    input_data = sys.stdin.read().split()\n    if not input_data:\n        return\n    \n    # First integer: N (size of the array)\n    n = int(input_data[0])\n    \n    # Next N integers: elements of the array\n    arr = list(map(int, input_data[1:n+1]))\n    \n    # Build the prefix sum array (1-based indexing for convenience)\n    prefix = [0] * (n + 1)\n    for i in range(n):\n        prefix[i + 1] = prefix[i] + arr[i]\n    \n    # Number of queries (assuming Q follows the array' || chr(59) || E' adjust if Q is given at the start)\n    idx = n + 1\n    if idx < len(input_data):\n        q = int(input_data[idx])\n        idx += 1\n        \n        results = []\n        for _ in range(q):\n            # Assuming 1-based indexing for Left (L) and Right (R)\n            l = int(input_data[idx])\n            r = int(input_data[idx + 1])\n            idx += 2\n            \n            # Range sum from L to R inclusive\n            range_sum = prefix[r] - prefix[l - 1]\n            results.append(str(range_sum))\n            \n        print("\\n".join(results))\n\nif __name__ == "__main__":\n    solve()', '2026-12-05T11:03:27.149Z'),
    ('776bce37-167b-4221-91fa-8d445fc0dec1', '956b4130-47d2-4871-afee-eebd1863ed13', 17, E'import sys\na=sys.stdin.read().split()' || chr(59) || ' n=int(a[0])' || chr(59) || ' print(sum(map(int,a[1:n+1])))', '2026-12-06T10:24:03.106Z'),
    ('91192935-8c82-4d91-9c4f-0834c2cf0b3b', '38ac9055-56ac-40cd-902d-849f6909204a', 5, E'# Chanakya University - Multi-Language Python 3.12 Sandbox\nname = input("Enter your name: ")\nprint(f"Hello, {name}! Welcome to Chanakya University Coding Arena.")\n\nnum = int(input("Enter a number to calculate its square: "))\nprint(f"The square of {num} is: {num * num}")\n\nprint("Counting down:")\nfor i in range(num, 0, -1):\n    print(f"T-minus {i}...")\nprint("Liftoff! Practice any Python logic freely here.")\n', '2026-12-06T10:24:11.540Z')
ON CONFLICT DO NOTHING;

-- Table: exams (0 rows)

-- Table: exam_problems (0 rows)

-- Table: exam_sessions (0 rows)

-- Table: submissions (0 rows)

-- Table: exam_submissions (0 rows)

-- Table: plagiarism_reviews (0 rows)

-- Table: gradebook (0 rows)

-- Table: exam_eligibility (0 rows)

-- Table: remedial_assignments (0 rows)

-- Table: learning_events (34 rows)
INSERT INTO "learning_events" ("id", "user_id", "subject_code", "event_type", "minutes", "metadata_json", "created_at") VALUES
    ('a1766cd4-4546-4606-89cc-dc3aca35fbd9', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-11-17T06:34:45.610Z'),
    ('3f29271e-c34c-45fd-8ee7-a6635ea8c358', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-11-17T06:34:45.613Z'),
    ('e5b0f634-b213-4370-ad29-cbbd3e238d9f', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-11-17T06:35:46.378Z'),
    ('24d72878-1c08-40e2-a8cf-6d2d0057a61a', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-11-17T06:35:46.382Z'),
    ('004251b1-e78c-43d2-911f-efb5decc02e9', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-02T08:55:45.450Z'),
    ('6e5a8fe5-3a99-4a7f-bf49-edd2d5bf18c1', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-02T08:55:45.456Z'),
    ('4dc6e788-316d-4bf3-8135-47346dc87287', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T05:45:32.786Z'),
    ('c0ae0bcd-9c3e-4058-9489-890fc71af698', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T05:45:32.794Z'),
    ('49d8fa75-c99f-4383-8d00-c2892897d74d', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T05:46:43.151Z'),
    ('dc592fef-8ad3-4a72-a28e-5421a312fe9a', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T05:46:43.157Z'),
    ('e006dd45-e0a0-4175-8193-2fcb744adbe4', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T06:58:19.681Z'),
    ('b0515557-68a7-46be-88f9-321d4c5638b4', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-03T06:58:19.688Z'),
    ('f9e05835-d156-4dd1-992a-bd3dae9e3437', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T09:07:56.043Z'),
    ('5b97c364-b96c-4f1f-be56-ba1223232faf', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T09:07:56.056Z'),
    ('2e9315a7-a12f-446d-82ae-ce24f18cf1e7', 'usr_std_01', 'OOP202', 'CODING', 1, '{"subjectCode":"OOP202","minutes":1}', '2026-12-04T10:17:04.593Z'),
    ('a16d6e3d-d330-4e5f-b147-d1ee162a454d', 'usr_std_01', 'OOP202', 'CODING', 1, '{"subjectCode":"OOP202","minutes":1}', '2026-12-04T10:17:04.596Z'),
    ('b7dac653-8e51-4c2c-8213-c5a8a04c4e55', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T10:34:17.336Z'),
    ('6a56d9d0-bfa2-4b5d-ae45-f02394f3b0c8', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T10:34:17.340Z'),
    ('de3d5704-c25b-4af2-8680-7cb66dec7283', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T11:02:50.849Z'),
    ('bcb041e0-9d88-449a-90f6-ccad45221eab', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T11:02:50.855Z'),
    ('81606b7f-8639-4f0d-a7cb-43ff04a5dbca', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T11:07:49.765Z'),
    ('110ee0e5-c3f0-4643-93bd-e79f4c86dcea', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T11:07:49.769Z'),
    ('a191ca96-7a83-47d7-ba28-9bead9e9eae6', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T12:29:08.558Z'),
    ('8e26deef-7897-4ee9-856c-ce61707b91cb', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T12:29:08.567Z'),
    ('8fe9bce3-8ca8-4b2b-9342-bb31a41e0a0b', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:07:39.262Z'),
    ('49513f72-7a51-43e6-b0ef-bdab38cfed62', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:07:39.266Z'),
    ('7e754bb8-e604-4f15-bc94-1ee8ec682b87', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:47:55.499Z'),
    ('714d7daf-ffb0-428b-987a-fe662e9f8ccd', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:47:55.504Z'),
    ('05b44101-c144-46bb-a38f-afa4770ed079', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:57:35.181Z'),
    ('9b119600-d1ea-4403-aa92-d0346802368d', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-04T13:57:35.184Z'),
    ('363f5cd4-6ffe-4087-b72f-8a52e979818b', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-05T04:53:16.812Z'),
    ('959b0019-031c-4e39-a248-0129fd091dd5', 'usr_std_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-05T04:53:16.820Z'),
    ('ab5c3dfc-2ead-4969-a603-6a8c683a2376', 'usr_fac_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-06T10:25:05.842Z'),
    ('596bfc80-e8b9-4911-85ac-0e92a6903a23', 'usr_fac_01', 'PRG301', 'CODING', 1, '{"subjectCode":"PRG301","minutes":1}', '2026-12-06T10:25:05.847Z')
ON CONFLICT DO NOTHING;

-- Table: stations (60 rows)
INSERT INTO "stations" ("id", "station_number", "ip_address", "row_name", "os", "cpu_cores", "ram_gb", "gpu_model", "sandbox_runtime", "status", "cpu_usage_pct", "ram_usage_pct", "student_usn", "student_name", "subject_code", "language", "current_problem_title", "session_minutes", "active_minutes", "idle_minutes", "total_submissions", "accepted_submissions", "last_heartbeat", "incident_notes", "agent_token", "hardware_json") VALUES
    ('PC-01', 1, '10.20.4.101', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'RUNNING_SANDBOX', 68, 72, '24MCA003', 'Arjun Kumar', 'PRG301', 'python', 'Array Range Sum Query', 46, 39, 7, 12, 9, '2026-12-06T10:22:32.833Z', NULL, '5163a60c41a10bad1d9c947420cf83512f1cfa8f49e52bbaa03e4b80a535ffd1', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-02', 2, '10.20.4.102', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'RUNNING_SANDBOX', 54, 61, '1CU23CS001', 'Demo Student', 'OOP202', 'java', 'Concurrent Bank Account Ledger', 31, 25, 6, 8, 6, '2026-12-06T10:21:32.834Z', NULL, '9c2b4efef593734de4cb569cf8bfbf79d60fb600f21c36c33fd564b20c2edd38', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-03', 3, '10.20.4.103', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'MAINTENANCE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-12-06T09:38:32.834Z', 'Keyboard replacement scheduled', '18395f5acebceb68caa502a90a21496173effc95dcd9ff5106caf9299b1fd373', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-04', 4, '10.20.4.104', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.933Z', NULL, 'c0f61bf8fa2a0426627f4a9eb17ec423dff201a4a90959c3641f984a6e08d8ad', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-05', 5, '10.20.4.105', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.934Z', NULL, '4fba4994b8a71aa4a7b7735e8b7671a1fee7a3d61d50d38b81d8745e35e84b31', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-06', 6, '10.20.4.106', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.934Z', NULL, '3034d5d17b57d83711dbc97195bb9c2459c850fa4000d64dcc83b6a805e5cad1', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-07', 7, '10.20.4.107', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.934Z', NULL, 'b05b7fac185586b0bf407e63e91a06a674e9fbbe1e3f31c834108c28ae8dbcc6', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-08', 8, '10.20.4.108', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.935Z', NULL, '207ccedf4d57b978b89cd0585e3bc3910307510c830822585a795ed559c2d42a', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-09', 9, '10.20.4.109', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.935Z', NULL, '63309b2bf8ae418cdb18a6d2aae62e5387424452a588cd19d55f5287d6e950fa', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-10', 10, '10.20.4.110', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, 'PRG301', 'python', NULL, 0, 0, 0, 1, 1, '2026-12-04T13:03:21.386Z', NULL, 'f818893faaa8c160b5132aeecf4b4e49b8d412c604dc7c4611ca96211741f9f0', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-11', 11, '10.20.4.111', 'Row A', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.935Z', NULL, 'd0a6f82b74b7c3c1c86ec69f6062ac9d570cfb5d6fa11c97a17f7de8cb9fce71', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-12', 12, '10.20.4.112', 'Row A', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, 'OOP202', 'java', NULL, 0, 0, 0, 0, 0, '2026-12-04T18:01:12.346Z', NULL, '2508d7c8b108dd376046a6fed29b1ae0f93e3285c1cb60fe13eacb86fa2def38', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-13', 13, '10.20.4.113', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.936Z', NULL, '8a9f922f7a333d50a2db8a893194c9f6ac47a04807ff44d6655204d36c1c9e8c', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-14', 14, '10.20.4.114', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.936Z', NULL, '3cd420cd5729a1921143b236db226b6bd9731a7a51094324b5ed19b078bf5231', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-15', 15, '10.20.4.115', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, '25PG00119', 'Arjun Kumar', 'OOP202', 'java', 'Manual Upload: Square Sum Check', 1, 1, 0, 0, 0, '2026-12-05T05:34:35.005Z', NULL, '49fb39e3348635c89ff00f0e53bac79a6cbc93fd9d60af927c743413bca61522', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-16', 16, '10.20.4.116', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.937Z', NULL, '72fb53819e6cc65aa4aa4a59e4cdc213eff945c61339f78d1696f9b911a7493c', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-17', 17, '10.20.4.117', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.937Z', NULL, 'b3818bd4460c79f81d092efd60986e236624284827f19ad9a8913779c7e11432', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-18', 18, '10.20.4.118', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, '25PG000013', 'Arjun Kumar', 'PRG301', 'python', 'ssss - MEDIUM Challenge', 1, 1, 0, 0, 0, '2026-12-05T11:01:20.904Z', NULL, '08f6a23ff002a958017e90c175689c8511d5a66035631e8c7159ea76f83a36df', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-19', 19, '10.20.4.119', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.938Z', NULL, 'cfc6b41ea78cd94931f3ebdf15cc26fe1a90eab7b0e0d98dab383b6391556da4', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-20', 20, '10.20.4.120', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.938Z', NULL, '765a374fef0e0e6960bfe68db8689fa073e35201226846c9b7b4fdaf25f5b0ae', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-21', 21, '10.20.4.121', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.938Z', NULL, 'bf4bf3bec0775bb01ee6f4f8b89ae883c8175737767f6c7b3054eed1a768dbf5', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-22', 22, '10.20.4.122', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.939Z', NULL, 'c2c2e6584c3cceb40b34db0cad7cab2798badb579006bd7751ca59f88bcf7351', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-23', 23, '10.20.4.123', 'Row B', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.939Z', NULL, 'd09c91303f7d388eb71ad92f5b3a6fb3117471fb824f24b4aabfc968b6a038f2', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-24', 24, '10.20.4.124', 'Row B', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.939Z', NULL, 'd2f7006f8db148541bf9114a9cebc4be9aa02697613ce002c103ae404c551874', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-25', 25, '10.20.4.125', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.940Z', NULL, '384c5eb736614509797febd4a67d435d883a02dea758303a78def64b5d1955d5', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-26', 26, '10.20.4.126', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.940Z', NULL, '30a1b806a25d5d10ea4713ca9b47d6bca5afa5f390914bc813db441b7bd0872f', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-27', 27, '10.20.4.127', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.940Z', NULL, 'c7721b2b0fc4f0b9309078e1a5795b2befd7d302168976f37caba2bbaf69a026', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-28', 28, '10.20.4.128', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.940Z', NULL, '2d94df1c953cfc73943a93d7bb4cba8f1c08da111823ac0afec53df594f9b285', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-29', 29, '10.20.4.129', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.941Z', NULL, 'b0da678b49cc7e2a3550d0439d7cf3a585c7a3e4b7b28fc19fb71e3bbf5663e6', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-30', 30, '10.20.4.130', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.941Z', NULL, '92f8450fa0a8d1336209bf310e57d05040c397414ff477b7a21fdde3d3bc4a21', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-31', 31, '10.20.4.131', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.941Z', NULL, '39168c3427c8db2c4ab2c328b14ffcdc2062bc8b919f4183e436f18bd0e95247', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-32', 32, '10.20.4.132', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.942Z', NULL, 'a892cbe3987e420990b0baf6896903e950b71d6b0e29559ae885abbd7d02c540', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-33', 33, '10.20.4.133', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.942Z', NULL, 'ba69954c7412d641bf418f87a60de67f7b169eb2c16fe0b8417ea605247ca1b5', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-34', 34, '10.20.4.134', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.942Z', NULL, '21702a7e19843ec426359213f893a9d2cf5f30489ee791f48d4f39b180b7ac51', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-35', 35, '10.20.4.135', 'Row C', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.943Z', NULL, 'b8b82b06127ec10139917c9b8a37c9a2c01ec53dd1b3660ac1ef79cc6b8f35d6', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-36', 36, '10.20.4.136', 'Row C', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.943Z', NULL, 'a599c054c390db6cd8bdcf1237d09c3400d89b65662dbd448e1df2b7cd540c0a', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-37', 37, '10.20.4.137', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.943Z', NULL, '9e8a70722e161da84a005d00b8ea6a27d66cf144bf046bd8720cc8caf2474b92', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-38', 38, '10.20.4.138', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.944Z', NULL, '6b5ba8f59ff6eba36b8923e16bb5af3cfd484cb144baeb6f1aa77f13d75a0820', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-39', 39, '10.20.4.139', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.944Z', NULL, '22c7da3f4d0b5f12ec29b0339d8f9cf31b7d4c8cc2401d6fc2b931d72c8f6bbd', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-40', 40, '10.20.4.140', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.944Z', NULL, '556a7cefa5b13d8b1c25b0001202c43ae05ad7bb234027dc40a3c2c38e03fe06', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-41', 41, '10.20.4.141', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.945Z', NULL, '2093d11287f8240ef6d00fbeed2eac7943ffbfd4c52e703b9ac7060dc4161dfd', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-42', 42, '10.20.4.142', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.945Z', NULL, '887fa7e7d76477bc53579656d317601b660e82a08a0319d9e316eae6be6004c6', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-43', 43, '10.20.4.143', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.945Z', NULL, '02b063652ad21c18228fdca78c9434ccc999320dc23c4bf9c66ec63bf23b2d13', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-44', 44, '10.20.4.144', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.946Z', NULL, '339df5f943d8560e3eb11798bd5121c78c48663a4a7ead13e2d20bab16d2b01e', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-45', 45, '10.20.4.145', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.946Z', NULL, '1b3e0de9f64c956b4705c55cc60c8078efa91ac31fd51f27d33daae7e1e6d34a', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-46', 46, '10.20.4.146', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.946Z', NULL, '6e414f228943c4bfffb825a7cbac83e1e08b2f555026158c7d35c944ce2f5408', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-47', 47, '10.20.4.147', 'Row D', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.947Z', NULL, '04fb6da80657eb5fc529f433953e9f35713d5d06a461e4c833ffe300f77f6b24', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-48', 48, '10.20.4.148', 'Row D', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.947Z', NULL, '1d8db1823e1d2ea29a6514f4555738ab3727d0a345970dc6d9852b82224136c4', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-49', 49, '10.20.4.149', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.948Z', NULL, 'be8fd009ad5ad1555b50d99c0276f661416260eda4fdf9baf7e935d7464ea494', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-50', 50, '10.20.4.150', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.949Z', NULL, '1f2f187a81e7d3b28e6091529999c6d684b6b76a30edbb455e5dbc231a9b5b03', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-51', 51, '10.20.4.151', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.949Z', NULL, '1797b5d2be96d89ebe609ba9e0673a07e353e37238b82d0fa212f72c675096b5', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-52', 52, '10.20.4.152', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.949Z', NULL, 'fc915c9ea899b72280f2ee4dd9b02c05da4ab0a8928dddc19783d57eb1192056', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-53', 53, '10.20.4.153', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.950Z', NULL, 'be14cdda809a89235486b6590993511512b9d55c1341980eb0729cfc12936d98', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-54', 54, '10.20.4.154', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.950Z', NULL, '9e5e91a36a59a5d6c24087d7b430d52967562933f4cc6c292d9f38a8a9949a55', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-55', 55, '10.20.4.155', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.951Z', NULL, '1f30011b7dec49b35002076bb195f077a84bf4525cafe4690fa72be1bdad55a5', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-56', 56, '10.20.4.156', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.951Z', NULL, 'f3010753c02661d041b6786238cda5babea1de2fcc46f5522efb456a9713da15', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-57', 57, '10.20.4.157', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.951Z', NULL, 'c55f60da2e288936dd1e1ab67e14919d4cb7c0f1879da9994f9b5d96e14d6c8b', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-58', 58, '10.20.4.158', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.952Z', NULL, '46bbffe6e4fcc8efeed52b392477bfb8d832b2a759c7cf34606cfaab451f98d6', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-59', 59, '10.20.4.159', 'Row E', 'Ubuntu 24.04 LTS', 16, 32, 'Intel UHD 770', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.952Z', NULL, 'aaa9e56eca975cab2da493e4ef730f594e8b462dc03f1c6f94d879ab12e9c2b7', '{"manufacturer":"Lab PC","model":"CodeArena Station"}'),
    ('PC-60', 60, '10.20.4.160', 'Row E', 'Windows 11 Pro', 16, 32, 'NVIDIA RTX 4060', 'gVisor-ready', 'OFFLINE', 0, 0, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, 0, '2026-11-17T06:30:22.952Z', NULL, '10814353ce28f3613fba42214b2bd42e69a9978d945dc5b8f17bdc6c5550303a', '{"manufacturer":"Lab PC","model":"CodeArena Station"}')
ON CONFLICT DO NOTHING;

-- Table: station_commands (2 rows)
INSERT INTO "station_commands" ("id", "station_id", "command", "status", "created_at", "acknowledged_at", "result") VALUES
    ('41505c14-1f43-4a7c-b681-32958ff650e4', 'PC-10', 'TERMINATE_SESSION', 'COMPLETED', '2026-12-04T13:03:21.385Z', '2026-12-04T13:03:21.385Z', 'Terminated by faculty'),
    ('ee0eda62-e880-46e9-91c1-cd7d5734cf0f', 'PC-12', 'TERMINATE_SESSION', 'COMPLETED', '2026-12-04T18:01:12.345Z', '2026-12-04T18:01:12.345Z', 'Terminated by faculty')
ON CONFLICT DO NOTHING;

-- Table: tickets (2 rows)
INSERT INTO "tickets" ("id", "station_id", "category", "severity", "description", "reported_by", "reported_at", "status", "assigned_to", "resolved_at") VALUES
    ('demo-ticket-pc03', 'PC-03', 'KEYBOARD_MOUSE', 'MEDIUM', 'Keyboard replacement scheduled after repeated key failures.', 'demo-faculty', '2026-11-17T06:30:23.124Z', 'OPEN', 'lab-agent', NULL),
    ('demo-ticket-pc04', 'PC-04', 'SANDBOX_CONTAINER', 'LOW', 'Sandbox image refresh completed' || chr(59) || ' station is back in service.', 'lab-agent', '2026-11-17T04:30:23.124Z', 'RESOLVED', 'demo-admin', '2026-11-17T05:30:23.124Z')
ON CONFLICT DO NOTHING;

-- Table: time_records (7 rows)
INSERT INTO "time_records" ("usn", "name", "school", "subject_code", "subject_name", "total_hours", "weekly_hours", "active_ratio", "submissions", "accuracy", "assigned_station", "last_active", "status") VALUES
    ('24MCA003', 'Arjun Kumar', 'School of Engineering (MCA / CS)', 'PRG301', 'Advanced Python & Algorithmic Design', 18.99999999999997, 5.699999999999998, 0.86, 26, 84, 'PC-01', '2026-12-05T04:53:16.819Z', 'ACTIVE'),
    ('1CU23CS001', 'Demo Student', 'School of Engineering (MCA / CS)', 'PRG301', 'Advanced Python & Algorithmic Design', 11.25, 3.4, 0.73, 14, 71, 'PC-02', '2026-11-17T06:26:23.122Z', 'IDLE'),
    ('24MCA017', 'Maya Rao', 'School of Engineering (MCA / CS)', 'PRG301', 'Advanced Python & Algorithmic Design', 9.75, 4.1, 0.79, 17, 76, 'PC-05', '2026-11-17T06:18:23.122Z', 'ACTIVE'),
    ('24MCA021', 'Neel Shah', 'School of Engineering', 'OOP202', 'Enterprise Systems & Java Architecture', 14, 4.8, 0.91, 21, 88, 'PC-06', '2026-11-17T06:22:23.122Z', 'ACTIVE'),
    ('24MCA032', 'Isha Nair', 'School of Engineering', 'SYS101', 'Systems Programming & Operating Engines', 8.5, 2.7, 0.68, 10, 65, 'PC-08', '2026-11-17T06:05:23.122Z', 'IDLE'),
    ('24MCA003', 'Arjun Kumar', '', 'OOP202', '', 0.03333333333333333, 0.03333333333333333, 1, 0, 0, '', '2026-12-04T10:17:04.596Z', 'ACTIVE'),
    ('CUP2025/00303', 'Deepak B', '', 'PRG301', '', 0.03333333333333333, 0.03333333333333333, 1, 0, 0, '', '2026-12-06T10:25:05.846Z', 'ACTIVE')
ON CONFLICT DO NOTHING;

-- Table: broadcasts (1 rows)
INSERT INTO "broadcasts" ("id", "message", "severity", "created_by", "created_at", "active") VALUES
    ('3946a50f-587f-4b05-bff4-849f93a617af', 'EXAM TODAY', 'INFO', 'usr_fac_01', '2026-12-02T08:53:11.104Z', 1)
ON CONFLICT DO NOTHING;

-- Table: notifications (9 rows)
INSERT INTO "notifications" ("id", "user_id", "title", "message", "severity", "read_at", "created_at") VALUES
    ('7ab1b32e-5e26-42c3-b0f5-5f433fcbddc8', 'demo-student', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.105Z'),
    ('02597cee-4b7e-437c-a2df-4640d84e4a00', 'demo-faculty', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.105Z'),
    ('728d35a8-e3c2-4e73-9601-6d772a8024d1', 'demo-admin', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.106Z'),
    ('10abef8a-c97e-4b08-b99e-fbf5b1d3009b', 'lab-agent', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.106Z'),
    ('4873dfe1-6ad6-4d59-8cd7-b5ad3d8d1e43', 'usr_std_01', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.108Z'),
    ('6e3bbca7-243f-4eae-9485-bb133a81b4aa', 'usr_fac_01', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.110Z'),
    ('22133884-7b50-4ec6-81c6-b590b1189b12', 'usr_coord_01', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.111Z'),
    ('41d669e0-00c8-418b-9d22-82988e1e2eca', 'usr_lab_01', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.111Z'),
    ('7a041bfd-dcaf-4f9b-9d8d-67255ccc8311', 'usr_adm_01', 'CodeArena Lab Broadcast', 'EXAM TODAY', 'INFO', NULL, '2026-12-02T08:53:11.112Z')
ON CONFLICT DO NOTHING;

-- Table: audit_logs (30 rows)
INSERT INTO "audit_logs" ("id", "user_id", "action", "entity_type", "entity_id", "details", "created_at") VALUES
    ('2c407541-ad5a-4d5a-98ba-34cd8ce3c509', 'demo-student', 'START', 'CODE_SESSION', 'session-33d2ca59-450e-41eb-a343-a6e880528cfe', '{"language":"python"}', '2026-11-17T06:35:02.014Z'),
    ('0c1a86d7-7239-462f-8612-c2b3ad1c68a0', 'demo-student', 'START', 'CODE_SESSION', 'session-25e007d7-3360-4d68-8ff5-92983fa72fa3', '{"language":"python"}', '2026-11-17T06:37:48.963Z'),
    ('82c11ffa-eef5-4ca0-b672-92baab0da3b2', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-11-20T05:37:28.349Z'),
    ('d8599822-7f21-45ca-b88a-bad61d4e4614', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-11-20T05:37:42.220Z'),
    ('6e7a55f9-a7a0-4822-8010-faf4b5bae172', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-02T08:54:56.929Z'),
    ('af6feff8-6ea8-4091-a33f-a9629f78db44', 'demo-student', 'START', 'CODE_SESSION', 'session-8d7102b9-c40c-41dc-ac2b-dcd130997a78', '{"language":"python"}', '2026-12-02T08:54:59.373Z'),
    ('1979d225-f046-472a-9d09-3ec30aefb2b1', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-02T08:55:02.022Z'),
    ('4c348b4a-59d6-49ed-ad63-6a7a2489b1f8', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-03T06:57:29.940Z'),
    ('54bab660-172e-45a0-8470-c43e8c0bb5b6', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-03T06:57:40.569Z'),
    ('b27796a7-48a8-48a5-aadc-cbd9d6c3d550', 'demo-student', 'START', 'CODE_SESSION', 'session-c7e296e7-8d88-4d23-9833-7b0caa637169', '{"language":"python"}', '2026-12-03T06:57:50.552Z'),
    ('fc08fe72-85ef-43de-afa1-9f6d85a4d9a9', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-03T06:57:53.706Z'),
    ('5eeb9cfb-e8bc-44dc-9a82-3a3bb4ea8a3c', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-03T06:58:13.468Z'),
    ('5ff996c8-562d-4c1c-95ed-e2b37bc236c5', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-03T06:58:16.687Z'),
    ('f7f67adf-1d02-472a-b1ca-d70520aa8dd4', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_103', '{"count":2}', '2026-12-04T09:12:38.345Z'),
    ('72bfc5e6-a92e-4588-a858-61039cc86861', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-04T10:16:19.812Z'),
    ('b23fdc88-e878-4367-b429-33a0cd397d79', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_102', '{"count":2}', '2026-12-04T10:16:30.447Z'),
    ('b738a07a-8495-4d37-9a4d-3879d29b907c', 'demo-student', 'START', 'CODE_SESSION', 'session-661751d6-863d-4a01-8141-8b47efd1a630', '{"language":"java"}', '2026-12-04T10:16:33.610Z'),
    ('94e0a7c5-af93-49a6-aa04-9e586912d8a6', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_102', '{"count":2}', '2026-12-04T10:16:35.897Z'),
    ('534eb8f4-c888-4d8c-97ab-047608db8ce5', 'usr_fac_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-04T10:55:37.415Z'),
    ('5db708e9-2a4b-4808-bbc0-92ec7b816830', 'usr_fac_01', 'TERMINATE_SANDBOX_SESSION', 'STATION', 'PC-10', '{"previousStudent":"1CU23CS001","commandId":"41505c14-1f43-4a7c-b681-32958ff650e4"}', '2026-12-04T13:03:21.388Z'),
    ('fea4b6ad-a7f1-4ef5-8251-e2e21fb59d08', 'usr_std_01', 'RUN', 'CODE', NULL, '{"language":"python"}', '2026-12-04T14:03:04.739Z'),
    ('449c0a12-0f03-4cf7-a493-75cd46ec2f6d', 'usr_std_01', 'RUN', 'CODE', NULL, '{"language":"python"}', '2026-12-04T14:03:07.433Z'),
    ('997b7d08-29cb-4f28-bfef-e9a4e72bd43c', 'usr_std_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-04T14:04:02.042Z'),
    ('ac16ec22-ede8-4f68-bd10-4c4336b2da9d', 'usr_fac_01', 'EVALUATE', 'PROBLEM', 'prob_101', '{"count":3}', '2026-12-04T17:27:59.692Z'),
    ('f6bee6ce-1a95-4111-a93f-455e0beb87a0', 'usr_fac_01', 'EVALUATE', 'PROBLEM', 'prob_102', '{"count":2}', '2026-12-04T17:28:27.033Z'),
    ('2e9ee40c-2deb-4e57-bc39-477b73108d36', 'usr_std_01', 'RUN', 'CODE', NULL, '{"language":"java"}', '2026-12-04T17:45:57.066Z'),
    ('9c2c2aa4-c4a1-4908-beee-2aa6cfd8a036', 'demo-student', 'RUN', 'CODE', NULL, '{"language":"python"}', '2026-12-04T18:01:12.244Z'),
    ('c1be85f3-5f4e-4af2-9b67-e6541e40d32d', 'demo-student', 'RUN', 'CODE', NULL, '{"language":"java"}', '2026-12-04T18:01:12.271Z'),
    ('98008a95-99b6-4434-8f22-5985367ba56d', 'demo-student', 'RUN', 'CODE', NULL, '{"language":"java"}', '2026-12-04T18:01:12.284Z'),
    ('d72f3129-5c78-474d-9b93-c9b7aa240e5f', 'usr_fac_01', 'TERMINATE_SANDBOX_SESSION', 'STATION', 'PC-12', '{"previousStudent":"1CU23CS001","commandId":"ee0eda62-e880-46e9-91c1-cd7d5734cf0f"}', '2026-12-04T18:01:12.347Z')
ON CONFLICT DO NOTHING;

-- Table: rate_limits (92 rows)
INSERT INTO "rate_limits" ("key", "window_start", "count") VALUES
    ('127.0.0.1:GET:/', 1794897053333, 1),
    ('127.0.0.1:GET:/api-proxy/health', 1795147357417, 1),
    ('127.0.0.1:GET:/favicon.ico', 1796201499672, 1),
    ('127.0.0.1:POST:/api/codearena/broadcasts', 1796201591101, 1),
    ('127.0.0.1:GET:/api/lms/sections/section_sys101_2026_27_a', 1796277479194, 3),
    ('127.0.0.1:GET:/api/lms/sections/section_oop202_2026_27_a', 1796278122821, 1),
    ('127.0.0.1:GET:/api/codearena/gradebook', 1796280917604, 3),
    ('127.0.0.1:GET:/api/codearena/exams', 1796280917612, 3),
    ('127.0.0.1:GET:/api/codearena/notifications', 1796280917626, 3),
    ('127.0.0.1:GET:/api/codearena/stream', 1796280917635, 1),
    ('127.0.0.1:GET:/api/lms/sections/section_prg301_2026_27_a', 1796280988580, 1),
    ('127.0.0.1:POST:/api/lms/sections/section_prg301_2026_27_a/problems', 1796280999811, 1),
    ('127.0.0.1:POST:/api/lms/sections/section_prg301_2026_27_a/enroll', 1796281032393, 1),
    ('127.0.0.1:POST:/api/lms/sections/section_oop202_2026_27_a/enroll', 1796281035920, 1),
    ('127.0.0.1:POST:/api/lms/sections/section_sys101_2026_27_a/enroll', 1796281037683, 2),
    ('127.0.0.1:GET:/health', 1796377268589, 1),
    ('127.0.0.1:GET:/api/lms/courses/course_prg301/assessments', 1796378235645, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/c5a28a8d-4d35-44a5-ac05-e8ab3ea6618f', 1796378255999, 1),
    ('127.0.0.1:POST:/api/lms/attempts/c5a28a8d-4d35-44a5-ac05-e8ab3ea6618f/autosave', 1796378256012, 1),
    ('127.0.0.1:POST:/api/lms/attempts/c5a28a8d-4d35-44a5-ac05-e8ab3ea6618f/submit', 1796378256024, 1),
    ('127.0.0.1:POST:/api/code/session/start', 1796379393599, 1),
    ('127.0.0.1:POST:/api/codearena/stream-token', 1796379393631, 1),
    ('127.0.0.1:GET:/api/code/session/stream', 1796379393644, 1),
    ('127.0.0.1:GET:/api/codearena/stations/PC-01/live-code', 1796381736547, 1),
    ('127.0.0.1:GET:/api/lms/student/courses', 1796382018219, 2),
    ('127.0.0.1:POST:/api/lms/attempts/e0402b15-6f1c-434f-ba6c-94ca72f83037/submit', 1796389376224, 1),
    ('127.0.0.1:POST:/api/lms/grades/2b48c607-13be-40fe-96f1-cccddf9b7268/dispute', 1796389376838, 1),
    ('127.0.0.1:POST:/api/codearena/stations/PC-10/terminate-session', 1796389401380, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/234171bf-c082-4aaf-8219-83c2f6eab27c', 1796392583521, 1),
    ('127.0.0.1:POST:/api/lms/attempts/234171bf-c082-4aaf-8219-83c2f6eab27c/autosave', 1796392590545, 1),
    ('127.0.0.1:POST:/api/lms/attempts/234171bf-c082-4aaf-8219-83c2f6eab27c/submit', 1796392590572, 1),
    ('127.0.0.1:GET:/api/codearena/learning-insights', 1796392600161, 2),
    ('127.0.0.1:GET:/api/health', 1796392802002, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/bdb293c6-3bc6-4572-aa01-7d33454ea312', 1796392980115, 1),
    ('127.0.0.1:POST:/api/codearena/submit', 1796393042067, 1),
    ('127.0.0.1:GET:/api/codearena/stations/PC-02/live-code', 1796405127101, 3),
    ('127.0.0.1:GET:/api/codearena/question-bank', 1796405152122, 2),
    ('127.0.0.1:POST:/api/codearena/evaluate', 1796405278972, 2),
    ('127.0.0.1:POST:/api/lms/assessments/002fbaa1-faf5-4ff1-80bb-30cf7045d412/evaluate', 1796406128361, 1),
    ('127.0.0.1:POST:/api/lms/grades/e99a62c3-48e4-4aec-99ad-14cd6b2a27bb/dispute', 1796406217607, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/3d3c3a3f-26d9-4cc2-9e14-3438da70dc50', 1796406298564, 1),
    ('127.0.0.1:POST:/api/lms/attempts/3d3c3a3f-26d9-4cc2-9e14-3438da70dc50/autosave', 1796406380750, 1),
    ('127.0.0.1:POST:/api/lms/attempts/3d3c3a3f-26d9-4cc2-9e14-3438da70dc50/submit', 1796406380781, 1),
    ('127.0.0.1:POST:/api/lms/grades/69da13b4-dd9b-48c7-902a-38502acea3ba/dispute', 1796406399956, 1),
    ('127.0.0.1:POST:/api/codearena/run', 1796407271993, 3),
    ('127.0.0.1:POST:/api/lms/attempts/1de50dc6-fd68-46a3-8e47-2dfbddb1424d/terminate', 1796407272303, 1),
    ('127.0.0.1:POST:/api/lms/attempts/1de50dc6-fd68-46a3-8e47-2dfbddb1424d/appeal', 1796407272313, 1),
    ('127.0.0.1:POST:/api/lms/attempts/1de50dc6-fd68-46a3-8e47-2dfbddb1424d/resume', 1796407272328, 1),
    ('127.0.0.1:POST:/api/codearena/stations/PC-12/terminate-session', 1796407272344, 1),
    ('127.0.0.1:GET:/student/assessments', 1796407772349, 1),
    ('127.0.0.1:POST:/api/lms/assessments/3015785f-c32e-4c37-a05a-660fb0d24b79/start', 1796407802482, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/6bf9f856-8a91-4ce2-8713-279bf9acf7c5', 1796407802491, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/cf956f92-49f2-43a8-9287-d1c98fd868a3', 1796407802510, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/b7945476-6918-445b-bef8-5eaf7b0188dd', 1796407802526, 1),
    ('127.0.0.1:POST:/api/lms/assessments/asmt_oop202_demo/start', 1796407802533, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/1de50dc6-fd68-46a3-8e47-2dfbddb1424d', 1796407802541, 1),
    ('127.0.0.1:POST:/api/lms/assessments/asmt_prg301_recur/start', 1796407802547, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/88c1a3e0-f18f-4077-8016-fd251a1d428a', 1796407802563, 1),
    ('127.0.0.1:POST:/api/lms/assessments/asmt_prg301_demo/start', 1796407802568, 1),
    ('127.0.0.1:POST:/api/codearena/projects', 1796446893944, 1),
    ('127.0.0.1:DELETE:/api/codearena/projects/proj_verify_tmp', 1796446893970, 1),
    ('127.0.0.1:POST:/api/lms/assessments/e96b3544-305f-48b7-883a-f557393e5b64/start', 1796448875000, 1),
    ('127.0.0.1:POST:/api/lms/attempts/3bbe5d15-b9f4-413c-93fa-924aae113bf8/resume', 1796449044080, 2),
    ('127.0.0.1:POST:/api/lms/attempts/3bbe5d15-b9f4-413c-93fa-924aae113bf8/appeal', 1796449073270, 4),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/3bbe5d15-b9f4-413c-93fa-924aae113bf8', 1796449076768, 8),
    ('127.0.0.1:POST:/api/lms/attempts/3bbe5d15-b9f4-413c-93fa-924aae113bf8/terminate', 1796449216807, 1),
    ('127.0.0.1:POST:/api/lms/assessments', 1796468384620, 3),
    ('127.0.0.1:POST:/api/lms/assessments/generate-ai', 1796468399921, 1),
    ('127.0.0.1:POST:/api/lms/assessments/b17e2798-bad7-4a23-b601-5c88e8db5cd6/start', 1796468480891, 1),
    ('127.0.0.1:POST:/api/lms/attempts/941c81b0-dd0b-4a2b-89a6-a2f9b6031ff8/terminate', 1796468490201, 1),
    ('127.0.0.1:POST:/api/lms/attempts/941c81b0-dd0b-4a2b-89a6-a2f9b6031ff8/appeal', 1796468508334, 1),
    ('127.0.0.1:GET:/api/lms/faculty/proctor-queue', 1796468517969, 9),
    ('127.0.0.1:POST:/api/lms/assessments/002fbaa1-faf5-4ff1-80bb-30cf7045d412/start', 1796468731004, 1),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/23e8f6eb-39ab-411b-9da4-25238e544580', 1796468731030, 1),
    ('127.0.0.1:POST:/api/lms/attempts/23e8f6eb-39ab-411b-9da4-25238e544580/autosave', 1796468734013, 1),
    ('127.0.0.1:POST:/api/lms/attempts/23e8f6eb-39ab-411b-9da4-25238e544580/submit', 1796468734032, 1),
    ('127.0.0.1:GET:/api/lms/smart-courses', 1796468941784, 2),
    ('127.0.0.1:GET:/api/lms/assessments', 1796468941787, 2),
    ('127.0.0.1:GET:/api/lms/bootstrap', 1796468941808, 2),
    ('127.0.0.1:GET:/api/codearena/analytics', 1796468941811, 2),
    ('127.0.0.1:GET:/api/codearena/stations', 1796468948603, 4),
    ('127.0.0.1:GET:/api/codearena/time-records', 1796468948605, 4),
    ('127.0.0.1:GET:/api/lms/assessments/attempt/941c81b0-dd0b-4a2b-89a6-a2f9b6031ff8', 1796551348841, 2),
    ('127.0.0.1:GET:/api/lms/student/assessments', 1796552629524, 2),
    ('127.0.0.1:GET:/api/codearena/plagiarism', 1796552629534, 2),
    ('127.0.0.1:GET:/api/lms/student/grades', 1796552629543, 2),
    ('127.0.0.1:GET:/api/codearena/subjects', 1796552642027, 6),
    ('127.0.0.1:GET:/api/codearena/projects', 1796552642039, 2),
    ('127.0.0.1:GET:/api/codearena/problems', 1796552642062, 4),
    ('127.0.0.1:GET:/api/codearena/drafts', 1796552642092, 4),
    ('127.0.0.1:POST:/api/codearena/drafts', 1796552643102, 2),
    ('127.0.0.1:POST:/api/codearena/time', 1796552705832, 2)
ON CONFLICT DO NOTHING;

-- Table: system_errors (86 rows)
INSERT INTO "system_errors" ("id", "severity", "source", "message", "stack", "request_id", "created_at", "resolved", "resolved_by", "resolved_at") VALUES
    ('a0107d19-102b-4e55-aa36-d5e3f030efb2', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-11-20T05:37:13.482Z', 0, NULL, NULL),
    ('3924a667-6ec0-4408-8dcd-911a6cde3bad', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-11-20T05:37:13.643Z', 0, NULL, NULL),
    ('5457d08a-24e8-480d-870c-586c6b412fc2', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-11-20T05:37:28.370Z', 0, NULL, NULL),
    ('231edac1-56c7-44ee-8461-43a669999549', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-11-20T05:37:42.261Z', 0, NULL, NULL),
    ('287b8e0e-cf5a-4be9-8c6d-46f372c82d8e', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-02T08:54:56.948Z', 0, NULL, NULL),
    ('3479364d-d93e-4728-a9df-57a38592712c', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-02T08:55:02.034Z', 0, NULL, NULL),
    ('8b5d6843-c188-4957-9249-f4c90237a548', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:44:37.820Z', 0, NULL, NULL),
    ('8267828f-c887-46ae-ae3c-66ee42212eb6', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:44:37.861Z', 0, NULL, NULL),
    ('45f07f78-27c4-4717-959b-992730fc5cbd', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:45:48.142Z', 0, NULL, NULL),
    ('ac1c2bf2-84be-444a-9bd2-c8a2bf68f4cb', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:45:48.214Z', 0, NULL, NULL),
    ('4b5a5a7b-b285-4056-a56c-73079605ce96', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:54:40.132Z', 0, NULL, NULL),
    ('920a5946-3949-444f-8795-b5c2b1630b8d', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T05:54:40.166Z', 0, NULL, NULL),
    ('6d78281c-d049-4aaf-ad99-fdc47bc54efc', 'WARN', 'api', 'You are not authorized for this LMS section', E'Error: You are not authorized for this LMS section\n    at lmsAssertSection (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:429:363)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:527:155)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T06:08:42.830Z', 0, NULL, NULL),
    ('813a00b1-5ac4-4df6-b608-60bc42d385cc', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T06:09:54.687Z', 0, NULL, NULL),
    ('20919311-126f-4771-a939-878b8e19bcdf', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:672:59)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-03T06:09:54.693Z', 0, NULL, NULL),
    ('735b90da-147a-4ef0-8ead-c3bac72b954b', 'WARN', 'api', 'Published CodeArena problem not found', E'Error: Published CodeArena problem not found\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:548:221)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:56:39.819Z', 0, NULL, NULL),
    ('7dd639f7-7390-4e95-9a99-58e6dd5415e2', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:57:29.962Z', 0, NULL, NULL),
    ('e4ddd9a9-ec5b-495c-9801-ea6f18ce6d84', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:57:40.596Z', 0, NULL, NULL),
    ('ba0c8862-ce65-4218-8138-a7e810251fc4', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:57:53.731Z', 0, NULL, NULL),
    ('63144fa7-39fc-48fb-9c48-e09be49493dc', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:58:13.487Z', 0, NULL, NULL),
    ('f96cbf27-a81d-4846-99a2-ed77cd3328b4', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-03T06:58:16.707Z', 0, NULL, NULL),
    ('d9c29233-06d5-4851-bba7-6524171ee369', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T09:07:01.095Z', 0, NULL, NULL),
    ('a22fd2e4-b83e-479a-bc55-a4cf32fe18f5', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:420:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:684:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T09:07:01.175Z', 0, NULL, NULL),
    ('07cc6b50-07c7-455d-9bdb-52d33382e911', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:660:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T09:12:38.364Z', 0, NULL, NULL),
    ('994bea22-422d-42c1-bd99-304dd46dc3e0', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:815:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T10:16:19.863Z', 0, NULL, NULL),
    ('27de4088-5bae-4f77-9a9d-338062efdf8f', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:815:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T10:16:30.484Z', 0, NULL, NULL),
    ('0891f656-3bf2-4e82-8e4c-bff3db6f8e97', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:815:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T10:16:35.929Z', 0, NULL, NULL),
    ('77500dc3-f9c1-4892-bc50-cc4718edd0cc', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:839:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T10:33:22.331Z', 0, NULL, NULL),
    ('c04623be-1e28-4a7e-95ce-d915117d62a1', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:839:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T10:33:22.355Z', 0, NULL, NULL),
    ('5ed1401e-6a6d-4a08-9178-1f6d01cfcb32', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:887:64)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T11:00:43.201Z', 0, NULL, NULL),
    ('0e113059-f296-4a83-aba0-e79f610bf5f8', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:872:40)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T11:00:43.210Z', 0, NULL, NULL),
    ('85b358c6-1782-4ac8-b44f-24cc28c8db1f', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:827:59)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T11:01:50.398Z', 0, NULL, NULL),
    ('2f4b857e-5e2c-487f-b968-e1ea725659e6', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:827:59)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T11:05:27.593Z', 0, NULL, NULL),
    ('4ddb0922-8d7e-47e7-9e30-ee39d47705b3', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:869:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T12:28:13.556Z', 0, NULL, NULL),
    ('e32a1ca9-cd39-44f5-89ef-c00b98bf1884', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:449:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:869:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T12:28:13.603Z', 0, NULL, NULL),
    ('a1b5358e-8cfa-4da1-9c79-4706fa304f0a', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:05:20.593Z', 0, NULL, NULL),
    ('980f8953-b37d-4fcf-8bc1-66e51dd54086', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:05:20.623Z', 0, NULL, NULL),
    ('89c370f0-e527-4b05-8801-7afbe6ace1cd', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:46:19.307Z', 0, NULL, NULL),
    ('d03a7d5f-61ff-41f7-9821-487c9b473e0c', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:46:19.362Z', 0, NULL, NULL),
    ('05705459-1c1f-4b03-9c7e-0c90b5a02496', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:54:41.353Z', 0, NULL, NULL),
    ('3f875201-50e2-4fe5-8213-03e47d779db2', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:55:23.359Z', 0, NULL, NULL),
    ('9cc85121-38f7-421d-b602-40a790a2d316', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:56:18.767Z', 0, NULL, NULL),
    ('ceab1445-65fa-4b95-a11c-e5ecb0d76d09', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:56:18.797Z', 0, NULL, NULL),
    ('1f377fa7-aef6-4f12-9f38-2ddf40b76725', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:59:39.327Z', 0, NULL, NULL),
    ('ed7bd650-64e2-4cda-9599-360f453149ab', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T13:59:39.352Z', 0, NULL, NULL),
    ('52856069-1532-40cc-b1f2-680f9645573a', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T14:00:40.404Z', 0, NULL, NULL),
    ('cb509123-1311-4aa4-b088-e06e6b0fda86', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T14:00:40.439Z', 0, NULL, NULL),
    ('2a7e3fd6-17c6-4b6a-9e5c-8817f56d368e', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T14:02:36.906Z', 0, NULL, NULL),
    ('bd094280-0418-4d3e-9812-af5b8c17cdc2', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:909:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T14:02:36.969Z', 0, NULL, NULL),
    ('3d53cdc6-ac55-4125-96a9-48cddf08c0fa', 'ERROR', 'api', 'CodeArena execution is unavailable until Docker sandboxing is enabled', E'Error: CodeArena execution is unavailable until Docker sandboxing is enabled\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:855:113)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T14:04:02.069Z', 0, NULL, NULL),
    ('93f509f5-9e90-4e41-bf16-a1826b3adf5b', 'WARN', 'api', 'Only students can access this endpoint', E'Error: Only students can access this endpoint\n    at Object.getStudentAssessments (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:236:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:636:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T17:32:16.832Z', 0, NULL, NULL),
    ('e67d87ad-ac67-4cd5-97c9-c0079a0308f1', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:923:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T17:42:59.877Z', 0, NULL, NULL),
    ('9cc28a7b-35de-4a40-bf85-75ffca4f5cc6', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:923:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T17:42:59.908Z', 0, NULL, NULL),
    ('1e3e1997-525e-4c25-a58d-5af5dfc57f47', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:03:04.394Z', 0, NULL, NULL),
    ('93e0ddac-5fb5-4311-920e-98e0ed31941d', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:03:04.419Z', 0, NULL, NULL),
    ('0285bb8f-acdd-4713-929e-c0f60e0a0927', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:03:41.117Z', 0, NULL, NULL),
    ('9e41b3e1-8c08-430e-9d1b-146ed8209130', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:03:41.162Z', 0, NULL, NULL),
    ('7896014d-1464-4873-a9e2-50cd840e9371', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:04:08.756Z', 0, NULL, NULL),
    ('d6a108c7-a539-40fc-a1d3-4c471dbf189d', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:04:08.792Z', 0, NULL, NULL),
    ('fd402a8a-9be8-4bcd-9711-e67135c3b2c9', 'WARN', 'api', 'Assessment already submitted', E'Error: Assessment already submitted\n    at Object.startAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:653:29)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:692:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T18:10:02.549Z', 0, NULL, NULL),
    ('d856b81b-a5e9-4b8f-95d1-a1171c66cd19', 'WARN', 'api', 'Assessment already submitted', E'Error: Assessment already submitted\n    at Object.startAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:653:29)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:692:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-04T18:10:02.570Z', 0, NULL, NULL),
    ('7e9c2c94-7375-4d0e-904b-1324e1dd0175', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:10:59.721Z', 0, NULL, NULL),
    ('ddb82276-9d52-4c03-a5c5-a6e269fe4915', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-04T18:10:59.760Z', 0, NULL, NULL),
    ('0194cc65-84c8-4c1b-a767-670246f7b46d', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T04:52:13.088Z', 0, NULL, NULL),
    ('4744bb27-e714-4b6d-8c37-577d0ccf3fe7', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T04:52:13.106Z', 0, NULL, NULL),
    ('44a6935e-aa31-4c26-9591-0baf5a1bfc5f', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T04:57:47.901Z', 0, NULL, NULL),
    ('f2b2be7e-5ab5-4aa3-b56f-ccb7710feead', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:937:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T04:58:54.900Z', 0, NULL, NULL),
    ('bee54d5d-20e7-4048-afd7-2206cb546d45', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T05:00:39.047Z', 0, NULL, NULL),
    ('48203c48-8941-4b75-953a-b88c10603931', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T05:00:39.065Z', 0, NULL, NULL),
    ('aa2e969a-4509-491d-ae5b-b4669990f73b', 'WARN', 'api', 'Attempt not found', E'Error: Attempt not found\n    at Object.submitAppeal (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:779:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:729:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T05:37:53.273Z', 0, NULL, NULL),
    ('6ed319ea-694d-497c-baa6-2fd02224ef74', 'WARN', 'api', 'Attempt not found', E'Error: Attempt not found\n    at Object.submitAppeal (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:779:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:729:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T05:37:57.256Z', 0, NULL, NULL),
    ('7a94bf1f-3fd3-434a-8d11-3a1972d698ac', 'WARN', 'api', 'Attempt not found', E'Error: Attempt not found\n    at Object.submitAppeal (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:779:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:729:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T05:37:58.515Z', 0, NULL, NULL),
    ('8a097e17-d662-42cd-b874-c6bb98388ebb', 'WARN', 'api', 'Attempt not found', E'Error: Attempt not found\n    at Object.submitAppeal (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:779:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:729:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T05:37:59.238Z', 0, NULL, NULL),
    ('1003fb96-bacf-4d4e-92fa-543eda3a4e92', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.createAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:527:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:678:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T10:59:44.627Z', 0, NULL, NULL),
    ('0a9874a8-c366-4259-9f3f-d926495a53ad', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.generateAIAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:591:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:685:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T10:59:59.932Z', 0, NULL, NULL),
    ('ea0a5829-8c2e-4972-88e3-66020e980977', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.createAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:527:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:678:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T11:00:02.823Z', 0, NULL, NULL),
    ('e9c31105-5cf7-4155-93b5-43b5da23fbd3', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.createAssessment (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:527:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:678:43)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)', '', '2026-12-05T11:00:09.235Z', 0, NULL, NULL),
    ('199af3e3-91ed-4dd1-ab77-b215505e76dd', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:00:27.342Z', 0, NULL, NULL),
    ('fab0cae0-e2cf-4605-996f-321ec3001517', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:00:27.379Z', 0, NULL, NULL),
    ('0db4959d-ea21-4817-b6e1-3c6366f5409e', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.getProctorQueue (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:1058:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:780:43)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:01:57.978Z', 0, NULL, NULL),
    ('e62bdd81-ff84-496e-b230-c50323695e26', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.getProctorQueue (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:1058:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:780:43)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:01:57.995Z', 0, NULL, NULL),
    ('6eeb2e73-83c5-4683-ab5e-05c238db17ae', 'WARN', 'api', 'Forbidden: Faculty access required', E'Error: Forbidden: Faculty access required\n    at Object.getProctorQueue (file:///C:/Users/saura/Downloads/codearena-lab-main/server/lmsSmartRoutes.mjs:1058:27)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:780:43)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:02:02.982Z', 0, NULL, NULL),
    ('ce678f73-40a2-4c07-9120-0b48d3ef2d17', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:02:12.554Z', 0, NULL, NULL),
    ('9f51ea35-cdf7-4d0f-914b-2df0e166990d', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-05T11:02:12.598Z', 0, NULL, NULL),
    ('bdd71ab5-a107-462a-8f0f-3b9a04518110', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-06T10:23:49.541Z', 0, NULL, NULL),
    ('4a426115-1251-4cd5-b498-89977c86ca1b', 'WARN', 'api', 'Forbidden', E'Error: Forbidden\n    at auth (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:466:64)\n    at Server.handle (file:///C:/Users/saura/Downloads/codearena-lab-main/server/index.mjs:964:41)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1464:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)', '', '2026-12-06T10:23:49.563Z', 0, NULL, NULL)
ON CONFLICT DO NOTHING;

-- Table: backups (0 rows)
