import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { neon, types as neonTypes } from '@neondatabase/serverless';
import pg from 'pg';

const ROOT = process.cwd();
const DATA_DIR = process.env.CODEARENA_DATA_DIR
  ? path.resolve(process.env.CODEARENA_DATA_DIR)
  : path.join(ROOT, 'server', 'data');
const DB_PATH = process.env.CODEARENA_DB_PATH
  ? path.resolve(process.env.CODEARENA_DB_PATH)
  : path.join(DATA_DIR, 'codearena.sqlite');

// Auto-load .env for local/dev runs when not in isolated test or explicit production mode.
function loadLocalEnv() {
  if (
    process.env.CODEARENA_PRODUCTION === '1' ||
    process.env.CODEARENA_DATA_DIR ||
    process.env.CODEARENA_DB_PATH ||
    process.env.CODEARENA_LOAD_ENV === '0'
  ) {
    return;
  }
  const envPath = path.join(ROOT, '.env');
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadLocalEnv();

const SQLITE_SCHEMA = `
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS subjects (id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, school TEXT, primary_language TEXT, faculty_name TEXT, description TEXT, requires_coding INTEGER);
CREATE TABLE IF NOT EXISTS problems (id TEXT PRIMARY KEY, subject_id TEXT, title TEXT, difficulty TEXT, category TEXT, points INTEGER, time_limit_ms INTEGER, memory_limit_mb INTEGER, statement TEXT, sample_input TEXT, sample_output TEXT, starter_codes TEXT, version INTEGER DEFAULT 1, published INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS test_cases (id TEXT PRIMARY KEY, problem_id TEXT, test_case_number INTEGER, input TEXT, expected_output TEXT, is_hidden INTEGER, weight INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, role TEXT, usn TEXT UNIQUE, password_hash TEXT, active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT, role TEXT, expires_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, user_id TEXT, semester TEXT, subject_code TEXT, problem_id TEXT, language TEXT, code TEXT, version INTEGER DEFAULT 1, updated_at TEXT, UNIQUE(user_id,semester,subject_code,problem_id,language));
CREATE TABLE IF NOT EXISTS draft_versions (id TEXT PRIMARY KEY, draft_id TEXT, version INTEGER, code TEXT, saved_at TEXT);
CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, user_id TEXT, problem_id TEXT, language TEXT, source_code TEXT, verdict TEXT, passed INTEGER, total INTEGER, runtime_ms INTEGER, memory_mb REAL, marks REAL, created_at TEXT, quality_json TEXT, exam_id TEXT, lms_section_id TEXT, plagiarism_score REAL DEFAULT 0, queue_status TEXT DEFAULT 'COMPLETED', queue_started_at TEXT);
CREATE TABLE IF NOT EXISTS stations (id TEXT PRIMARY KEY, station_number INTEGER UNIQUE, ip_address TEXT, row_name TEXT, os TEXT, cpu_cores INTEGER, ram_gb INTEGER, gpu_model TEXT, sandbox_runtime TEXT, status TEXT, cpu_usage_pct INTEGER, ram_usage_pct INTEGER, student_usn TEXT, student_name TEXT, subject_code TEXT, language TEXT, current_problem_title TEXT, session_minutes INTEGER, active_minutes INTEGER, idle_minutes INTEGER, total_submissions INTEGER, accepted_submissions INTEGER, last_heartbeat TEXT, incident_notes TEXT, agent_token TEXT, hardware_json TEXT);
CREATE TABLE IF NOT EXISTS time_records (usn TEXT, name TEXT, school TEXT, subject_code TEXT, subject_name TEXT, total_hours REAL, weekly_hours REAL, active_ratio REAL, submissions INTEGER, accuracy REAL, assigned_station TEXT, last_active TEXT, status TEXT, PRIMARY KEY(usn, subject_code));
CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, station_id TEXT, category TEXT, severity TEXT, description TEXT, reported_by TEXT, reported_at TEXT, status TEXT, assigned_to TEXT, resolved_at TEXT);
CREATE TABLE IF NOT EXISTS broadcasts (id TEXT PRIMARY KEY, message TEXT, severity TEXT, created_by TEXT, created_at TEXT, active INTEGER);
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, user_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY, title TEXT, subject_code TEXT, starts_at TEXT, ends_at TEXT, status TEXT, submission_limit INTEGER DEFAULT 5, auto_submit INTEGER DEFAULT 1, published INTEGER DEFAULT 0, created_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS exam_problems (exam_id TEXT, problem_id TEXT, position INTEGER, PRIMARY KEY(exam_id,problem_id));
CREATE TABLE IF NOT EXISTS exam_sessions (id TEXT PRIMARY KEY, exam_id TEXT, user_id TEXT, started_at TEXT, last_seen_at TEXT, submitted_at TEXT, locked INTEGER DEFAULT 0, UNIQUE(exam_id,user_id));
CREATE TABLE IF NOT EXISTS exam_submissions (exam_id TEXT, user_id TEXT, submission_id TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS question_versions (id TEXT PRIMARY KEY, problem_id TEXT, version INTEGER, snapshot_json TEXT, created_at TEXT, created_by TEXT);
CREATE TABLE IF NOT EXISTS gradebook (id TEXT PRIMARY KEY, user_id TEXT, subject_code TEXT, assessment_type TEXT, assessment_id TEXT, marks REAL, max_marks REAL, locked INTEGER DEFAULT 0, overridden INTEGER DEFAULT 0, updated_at TEXT, UNIQUE(user_id,subject_code,assessment_type,assessment_id));
CREATE TABLE IF NOT EXISTS plagiarism_reviews (id TEXT PRIMARY KEY, submission_id TEXT, compared_submission_id TEXT, similarity REAL, evidence_json TEXT, status TEXT DEFAULT 'PENDING', reviewed_by TEXT, reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, message TEXT, severity TEXT, read_at TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS learning_events (id TEXT PRIMARY KEY, user_id TEXT, subject_code TEXT, event_type TEXT, minutes INTEGER, metadata_json TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER, count INTEGER);
CREATE TABLE IF NOT EXISTS remedial_assignments (id TEXT PRIMARY KEY, user_id TEXT, subject_code TEXT, topic TEXT, required_minutes INTEGER DEFAULT 30, completed_minutes INTEGER DEFAULT 0, status TEXT DEFAULT 'REQUIRED', created_at TEXT, completed_at TEXT);
CREATE TABLE IF NOT EXISTS exam_eligibility (user_id TEXT, subject_code TEXT, eligible INTEGER DEFAULT 0, approved INTEGER DEFAULT 0, approved_by TEXT, approved_at TEXT, reason TEXT, updated_at TEXT, PRIMARY KEY(user_id,subject_code));
CREATE TABLE IF NOT EXISTS station_commands (id TEXT PRIMARY KEY, station_id TEXT, command TEXT, status TEXT DEFAULT 'QUEUED', created_at TEXT, acknowledged_at TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS system_errors (id TEXT PRIMARY KEY, severity TEXT, source TEXT, message TEXT, stack TEXT, request_id TEXT, created_at TEXT, resolved INTEGER DEFAULT 0, resolved_by TEXT, resolved_at TEXT);
CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY, kind TEXT, location TEXT, size_bytes INTEGER, checksum TEXT, created_at TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS academic_terms (id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, status TEXT DEFAULT 'PLANNED', created_at TEXT);
CREATE TABLE IF NOT EXISTS lms_courses (id TEXT PRIMARY KEY, course_code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, description TEXT, credits INTEGER DEFAULT 3, subject_id TEXT, department TEXT, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS lms_sections (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, term_id TEXT NOT NULL, section_code TEXT NOT NULL, room TEXT, schedule_json TEXT, capacity INTEGER DEFAULT 60, status TEXT DEFAULT 'ACTIVE', created_at TEXT, UNIQUE(course_id,term_id,section_code));
CREATE TABLE IF NOT EXISTS lms_enrollments (id TEXT PRIMARY KEY, section_id TEXT NOT NULL, user_id TEXT NOT NULL, enrollment_status TEXT DEFAULT 'ENROLLED', enrolled_at TEXT, completed_at TEXT, UNIQUE(section_id,user_id));
CREATE TABLE IF NOT EXISTS lms_faculty_assignments (id TEXT PRIMARY KEY, section_id TEXT NOT NULL, user_id TEXT NOT NULL, assignment_role TEXT DEFAULT 'FACULTY', assigned_at TEXT, active INTEGER DEFAULT 1, UNIQUE(section_id,user_id));
CREATE TABLE IF NOT EXISTS lms_course_problems (id TEXT PRIMARY KEY, section_id TEXT NOT NULL, problem_id TEXT NOT NULL, assessment_type TEXT DEFAULT 'PRACTICE', available_from TEXT, due_at TEXT, required INTEGER DEFAULT 0, max_attempts INTEGER DEFAULT 0, weight REAL DEFAULT 1, published INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, UNIQUE(section_id,problem_id));
CREATE TABLE IF NOT EXISTS lms_learning_modules (id TEXT PRIMARY KEY, section_id TEXT NOT NULL, title TEXT NOT NULL, topic TEXT, position INTEGER DEFAULT 1, required_minutes INTEGER DEFAULT 0, published INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS lms_module_progress (id TEXT PRIMARY KEY, module_id TEXT NOT NULL, user_id TEXT NOT NULL, completed_minutes INTEGER DEFAULT 0, status TEXT DEFAULT 'NOT_STARTED', completed_at TEXT, updated_at TEXT, UNIQUE(module_id,user_id));
CREATE TABLE IF NOT EXISTS lms_audit_events (id TEXT PRIMARY KEY, user_id TEXT, section_id TEXT, event_type TEXT NOT NULL, entity_id TEXT, metadata_json TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, language TEXT, semester TEXT, faculty_id TEXT, max_seats INTEGER DEFAULT 60, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS enrollments (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, course_id TEXT NOT NULL, status TEXT DEFAULT 'ACTIVE', enrolled_at TEXT, UNIQUE(student_id,course_id));
CREATE TABLE IF NOT EXISTS assessments (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, created_by TEXT NOT NULL, title TEXT NOT NULL, assessment_type TEXT DEFAULT 'LAB_TEST', creation_mode TEXT DEFAULT 'MANUAL', topic_tags TEXT, problem_statement TEXT, starter_code TEXT, total_marks INTEGER DEFAULT 100, logic_weight_pct INTEGER DEFAULT 70, quality_weight_pct INTEGER DEFAULT 30, duration_minutes INTEGER DEFAULT 60, strict_tab_lock INTEGER DEFAULT 1, is_published INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS assessment_test_cases (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, input_data TEXT, expected_output TEXT, is_hidden INTEGER DEFAULT 1, marks_weight INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS student_attempts (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, student_id TEXT NOT NULL, status TEXT DEFAULT 'IN_PROGRESS', started_at TEXT, remaining_seconds INTEGER, current_code TEXT, violation_reason TEXT, appeal_reason TEXT, appeal_status TEXT DEFAULT 'NONE', reg_no TEXT, system_no TEXT, created_at TEXT, updated_at TEXT, UNIQUE(assessment_id,student_id));
CREATE TABLE IF NOT EXISTS proctor_audit_logs (id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, event_type TEXT NOT NULL, actor_id TEXT, notes TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS gradebook_records (id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, student_id TEXT NOT NULL, assessment_id TEXT NOT NULL, auto_logic_marks REAL DEFAULT 0, auto_quality_marks REAL DEFAULT 0, auto_total_marks REAL DEFAULT 0, faculty_override_marks REAL, final_marks REAL DEFAULT 0, re_eval_requested INTEGER DEFAULT 0, student_dispute_note TEXT, faculty_override_reason TEXT, overridden_by TEXT, overridden_at TEXT, passed_cases INTEGER DEFAULT 0, total_cases INTEGER DEFAULT 0, quality_score INTEGER DEFAULT 0, reg_no TEXT, system_no TEXT, submitted_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(attempt_id));
CREATE TABLE IF NOT EXISTS practice_projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, project_name TEXT NOT NULL, subject_code TEXT, subject_name TEXT, topic TEXT, language TEXT NOT NULL, language_label TEXT, files_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS course_syllabi (id TEXT PRIMARY KEY, course_id TEXT UNIQUE NOT NULL, subject_code TEXT NOT NULL, subject_title TEXT, overview TEXT, linked_runtime TEXT, modules_json TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS course_notes (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, subject_code TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, unit_topic TEXT, file_name TEXT NOT NULL, file_type TEXT, r2_key TEXT NOT NULL, r2_url TEXT, file_size_bytes INTEGER DEFAULT 0, extracted_text TEXT, indexed_for_ai INTEGER DEFAULT 1, uploaded_by TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS class_assignments (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, subject_code TEXT NOT NULL, note_id TEXT, unit_topic TEXT, title TEXT NOT NULL, description TEXT, language TEXT DEFAULT 'python', starter_code TEXT, due_at TEXT, max_marks INTEGER DEFAULT 50, is_published INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS class_assignment_submissions (id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT, reg_no TEXT, code TEXT, status TEXT DEFAULT 'SUBMITTED', score REAL, feedback TEXT, submitted_at TEXT, UNIQUE(assignment_id,student_id));
CREATE TABLE IF NOT EXISTS remote_assessment_requests (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT NOT NULL, usn TEXT NOT NULL, reason TEXT, location_note TEXT, status TEXT DEFAULT 'PENDING', reviewed_by TEXT, reviewer_note TEXT, reviewed_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(assessment_id,student_id));
`;

// Configure Postgres type parsers to match JS numeric/ISO-string semantics used by the app.
for (const typeSet of [neonTypes, pg.types]) {
  typeSet.setTypeParser(typeSet.builtins.INT8, (val) => {
    const n = Number(val);
    return Number.isSafeInteger(n) ? n : val;
  });
  typeSet.setTypeParser(typeSet.builtins.NUMERIC, (val) => {
    const n = Number(val);
    return Number.isFinite(n) ? n : val;
  });
  typeSet.setTypeParser(typeSet.builtins.TIMESTAMPTZ, (val) => new Date(val).toISOString());
}

/**
 * Converts SQLite-style `?` placeholders and idioms into parameterized PostgreSQL SQL (`$1, $2, ...`).
 */
function toPgQuery(sql, args = []) {
  let out = '';
  let paramIdx = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += sql[++i];
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === '?') {
      out += `$${++paramIdx}`;
      continue;
    }
    out += ch;
  }

  let q = out.trim().replace(/;\s*$/, '');
  const isInsertOrIgnore = /INSERT\s+OR\s+IGNORE\s+INTO/i.test(q);
  const isReplaceRateLimits = /INSERT\s+OR\s+REPLACE\s+INTO\s+rate_limits/i.test(q);

  q = q.replace(/INSERT\s+OR\s+IGNORE\s+INTO/ig, 'INSERT INTO');
  q = q.replace(/INSERT\s+OR\s+REPLACE\s+INTO\s+rate_limits/ig, 'INSERT INTO rate_limits');

  if (isReplaceRateLimits && /VALUES/i.test(q)) {
    q += ' ON CONFLICT (key) DO UPDATE SET window_start = EXCLUDED.window_start, count = EXCLUDED.count';
  } else if (isInsertOrIgnore && /VALUES/i.test(q)) {
    q += ' ON CONFLICT DO NOTHING';
  }

  // Convert SQLite datetime('now', ...) into UTC ISO-8601 TEXT expressions so TEXT comparisons work cleanly.
  q = q.replace(
    /datetime\(\s*'now'\s*,\s*'-([0-9]+)\s+seconds'\s*\)/ig,
    `to_char((CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '$1 seconds', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
  );
  q = q.replace(
    /datetime\(\s*'now'\s*\)/ig,
    `to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
  );
  // SQLite 2-arg MAX(COALESCE(...), x) -> PostgreSQL GREATEST(COALESCE(...), x)
  q = q.replace(/\bMAX\(\s*COALESCE\(/ig, 'GREATEST(COALESCE(');
  q = q.replace(/\bOR\s+REPLACE\b/ig, '');

  const normalizedArgs = args.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v;
  });

  return { text: q, params: normalizedArgs };
}

class PostgresDatabase {
  constructor(url) {
    this.url = url;
    this.isNeon = /\.neon\.(tech|build)|neon\.tech/i.test(url) || process.env.CODEARENA_USE_NEON_SDK === '1';
    this.sqlClient = this.isNeon ? neon(url, { fullResults: true }) : null;
    this.pool = this.isNeon
      ? null
      : new pg.Pool({
          connectionString: url,
          ssl: /sslmode=require/i.test(url) ? { rejectUnauthorized: false } : undefined,
        });
    this.schemaPath = path.join(ROOT, 'database_postgresql_schema.sql');
    this.readyPromise = null;
  }

  async executeRaw(text, params = []) {
    if (this.sqlClient) {
      return this.sqlClient.query(text, params);
    }
    return this.pool.query(text, params);
  }

  async init() {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        await this.executeRaw('SELECT 1');
        const check = await this.executeRaw(
          `SELECT to_regclass('public.users') AS u, to_regclass('public.assessments') AS a, to_regclass('public.practice_projects') AS p`
        );
        const row = check.rows?.[0];
        if (!row?.u || !row?.a || !row?.p) {
          if (existsSync(this.schemaPath)) {
            const ddl = readFileSync(this.schemaPath, 'utf8');
            for (const statement of ddl.split(/;\s*\r?\n/).map((s) => s.trim()).filter(Boolean)) {
              await this.executeRaw(statement);
            }
          }
          const extraDdl = [
            `CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, language TEXT, semester TEXT, faculty_id TEXT, max_seats INTEGER DEFAULT 60, created_at TEXT, updated_at TEXT)`,
            `CREATE TABLE IF NOT EXISTS enrollments (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, course_id TEXT NOT NULL, status TEXT DEFAULT 'ACTIVE', enrolled_at TEXT, UNIQUE(student_id,course_id))`,
            `CREATE TABLE IF NOT EXISTS assessments (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, created_by TEXT NOT NULL, title TEXT NOT NULL, assessment_type TEXT DEFAULT 'LAB_TEST', creation_mode TEXT DEFAULT 'MANUAL', topic_tags TEXT, problem_statement TEXT, starter_code TEXT, total_marks INTEGER DEFAULT 100, logic_weight_pct INTEGER DEFAULT 70, quality_weight_pct INTEGER DEFAULT 30, duration_minutes INTEGER DEFAULT 60, strict_tab_lock INTEGER DEFAULT 1, is_published INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT)`,
            `CREATE TABLE IF NOT EXISTS assessment_test_cases (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, input_data TEXT, expected_output TEXT, is_hidden INTEGER DEFAULT 1, marks_weight INTEGER DEFAULT 1)`,
            `CREATE TABLE IF NOT EXISTS student_attempts (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, student_id TEXT NOT NULL, status TEXT DEFAULT 'IN_PROGRESS', started_at TEXT, remaining_seconds INTEGER, current_code TEXT, violation_reason TEXT, appeal_reason TEXT, appeal_status TEXT DEFAULT 'NONE', reg_no TEXT, system_no TEXT, created_at TEXT, updated_at TEXT, UNIQUE(assessment_id,student_id))`,
            `CREATE TABLE IF NOT EXISTS proctor_audit_logs (id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, event_type TEXT NOT NULL, actor_id TEXT, notes TEXT, created_at TEXT)`,
            `CREATE TABLE IF NOT EXISTS gradebook_records (id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, student_id TEXT NOT NULL, assessment_id TEXT NOT NULL, auto_logic_marks REAL DEFAULT 0, auto_quality_marks REAL DEFAULT 0, auto_total_marks REAL DEFAULT 0, faculty_override_marks REAL, final_marks REAL DEFAULT 0, re_eval_requested INTEGER DEFAULT 0, student_dispute_note TEXT, faculty_override_reason TEXT, overridden_by TEXT, overridden_at TEXT, passed_cases INTEGER DEFAULT 0, total_cases INTEGER DEFAULT 0, quality_score INTEGER DEFAULT 0, reg_no TEXT, system_no TEXT, submitted_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(attempt_id))`,
            `CREATE TABLE IF NOT EXISTS practice_projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, project_name TEXT NOT NULL, subject_code TEXT, subject_name TEXT, topic TEXT, language TEXT NOT NULL, language_label TEXT, files_json TEXT NOT NULL, updated_at TEXT NOT NULL)`,
            `ALTER TABLE users ADD COLUMN IF NOT EXISTS external_id TEXT UNIQUE`,
            `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS lms_section_id TEXT`,
            `ALTER TABLE submissions ADD COLUMN IF NOT EXISTS queue_started_at TIMESTAMPTZ`,
          ];
          for (const statement of extraDdl) {
            await this.executeRaw(statement);
          }
        }
        const courseFeatureDdl = [
          `CREATE TABLE IF NOT EXISTS course_syllabi (id TEXT PRIMARY KEY, course_id TEXT UNIQUE NOT NULL, subject_code TEXT NOT NULL, subject_title TEXT, overview TEXT, linked_runtime TEXT, modules_json TEXT, updated_by TEXT, updated_at TEXT)`,
          `CREATE TABLE IF NOT EXISTS course_notes (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, subject_code TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, unit_topic TEXT, file_name TEXT NOT NULL, file_type TEXT, r2_key TEXT NOT NULL, r2_url TEXT, file_size_bytes INTEGER DEFAULT 0, extracted_text TEXT, indexed_for_ai INTEGER DEFAULT 1, uploaded_by TEXT, created_at TEXT, updated_at TEXT)`,
          `CREATE TABLE IF NOT EXISTS class_assignments (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, subject_code TEXT NOT NULL, note_id TEXT, unit_topic TEXT, title TEXT NOT NULL, description TEXT, language TEXT DEFAULT 'python', starter_code TEXT, due_at TEXT, max_marks INTEGER DEFAULT 50, is_published INTEGER DEFAULT 1, created_by TEXT, created_at TEXT, updated_at TEXT)`,
          `CREATE TABLE IF NOT EXISTS class_assignment_submissions (id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT, reg_no TEXT, code TEXT, status TEXT DEFAULT 'SUBMITTED', score REAL, feedback TEXT, submitted_at TEXT, UNIQUE(assignment_id,student_id))`,
          `CREATE TABLE IF NOT EXISTS remote_assessment_requests (id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL, student_id TEXT NOT NULL, student_name TEXT NOT NULL, usn TEXT NOT NULL, reason TEXT, location_note TEXT, status TEXT DEFAULT 'PENDING', reviewed_by TEXT, reviewer_note TEXT, reviewed_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(assessment_id,student_id))`,
          `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS question_sets_json TEXT`,
          `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS grounded_notes_json TEXT`,
          `ALTER TABLE assessments ADD COLUMN IF NOT EXISTS total_sets INTEGER DEFAULT 1`,
          `ALTER TABLE student_attempts ADD COLUMN IF NOT EXISTS assigned_set_index INTEGER DEFAULT 1`,
          `ALTER TABLE student_attempts ADD COLUMN IF NOT EXISTS shuffled_order_json TEXT`,
          `ALTER TABLE student_attempts ADD COLUMN IF NOT EXISTS assessment_mode TEXT DEFAULT 'LAB'`,
          `ALTER TABLE stations ADD COLUMN IF NOT EXISTS assigned_set_index INTEGER`,
        ];
        for (const statement of courseFeatureDdl) {
          await this.executeRaw(statement);
        }
      })();
    }
    return this.readyPromise;
  }

  async all(sql, args = []) {
    await this.init();
    const { text, params } = toPgQuery(sql, args);
    const res = await this.executeRaw(text, params);
    return res.rows || [];
  }

  async get(sql, args = []) {
    const rows = await this.all(sql, args);
    return rows[0];
  }

  async run(sql, args = []) {
    await this.init();
    const { text, params } = toPgQuery(sql, args);
    const res = await this.executeRaw(text, params);
    return { changes: Number(res.rowCount ?? 0) };
  }

  async exec(sql) {
    await this.init();
    const cleaned = String(sql)
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    for (const statement of cleaned.split(/;\s*\r?\n/).map((s) => s.trim().replace(/;\s*$/, '')).filter(Boolean)) {
      await this.executeRaw(statement);
    }
  }

  prepare(sql) {
    return {
      run: (...args) => this.run(sql, args),
      all: (...args) => this.all(sql, args),
      get: (...args) => this.get(sql, args),
    };
  }
}

class SqliteDatabase {
  constructor(dbPath) {
    mkdirSync(path.dirname(dbPath), { recursive: true });
    this.sqlite = new DatabaseSync(dbPath);
    this.sqlite.exec(SQLITE_SCHEMA);
    try { this.sqlite.exec('ALTER TABLE users ADD COLUMN external_id TEXT'); } catch {}
    try { this.sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_external_id ON users(external_id)'); } catch {}
    try { this.sqlite.exec('ALTER TABLE submissions ADD COLUMN queue_started_at TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE submissions ADD COLUMN lms_section_id TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE student_attempts ADD COLUMN reg_no TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE student_attempts ADD COLUMN system_no TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN passed_cases INTEGER DEFAULT 0'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN total_cases INTEGER DEFAULT 0'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN quality_score INTEGER DEFAULT 0'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN reg_no TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN system_no TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE gradebook_records ADD COLUMN submitted_at TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE assessments ADD COLUMN question_sets_json TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE assessments ADD COLUMN grounded_notes_json TEXT'); } catch {}
    try { this.sqlite.exec('ALTER TABLE assessments ADD COLUMN total_sets INTEGER DEFAULT 1'); } catch {}
    try { this.sqlite.exec('ALTER TABLE student_attempts ADD COLUMN assigned_set_index INTEGER DEFAULT 1'); } catch {}
    try { this.sqlite.exec('ALTER TABLE student_attempts ADD COLUMN shuffled_order_json TEXT'); } catch {}
    try { this.sqlite.exec("ALTER TABLE student_attempts ADD COLUMN assessment_mode TEXT DEFAULT 'LAB'"); } catch {}
    try { this.sqlite.exec('ALTER TABLE stations ADD COLUMN assigned_set_index INTEGER'); } catch {}
  }

  async init() {}

  async exec(sql) {
    this.sqlite.exec(sql);
  }

  prepare(sql) {
    const compiled = this.sqlite.prepare(sql);
    return {
      run: async (...args) => compiled.run(...args),
      all: async (...args) => compiled.all(...args),
      get: async (...args) => compiled.get(...args),
    };
  }
}

let db;
const databaseUrl = process.env.DATABASE_URL || process.env.CODEARENA_DATABASE_URL;
if (databaseUrl) {
  db = new PostgresDatabase(databaseUrl);
  console.log(
    db.isNeon
      ? 'CodeArena database: Neon PostgreSQL (@neondatabase/serverless)'
      : 'CodeArena database: PostgreSQL (pg)'
  );
} else {
  db = new SqliteDatabase(DB_PATH);
  console.log('CodeArena database: SQLite development profile');
}

export { db, DB_PATH, DATA_DIR };
