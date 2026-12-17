import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

const base = 'http://127.0.0.1:8889';
let proc;

const headers = (id, role, name, usn) => ({
  'Content-Type': 'application/json',
  'X-User-Id': id,
  'X-User-Role': role,
  'X-User-Name': name,
  'X-User-USN': usn,
});

async function req(path, options = {}) {
  const r = await fetch(base + path, {
    ...options,
    headers: {
      ...headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
      ...(options.headers || {}),
    },
  });
  const body = await r.json();
  return { r, body };
}

before(async () => {
  await rm('server/data_test_course_sets', { recursive: true, force: true });
  proc = spawn(process.execPath, ['server/index.mjs'], {
    env: {
      ...process.env,
      CODEARENA_DATA_DIR: 'server/data_test_course_sets',
      CODEARENA_PORT: '8889',
      CODEARENA_ALLOW_HEADER_AUTH: '1',
      CODEARENA_DOCKER: '0',
    },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server start timeout')), 8000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes('CodeArena API listening')) {
        clearTimeout(t);
        resolve();
      }
    });
    proc.stderr.on('data', (d) => process.stderr.write(d));
  });
});

after(() => proc?.kill());

test('Course Syllabi, Notes repository with R2 manifest key, and Class Assignments sync work end-to-end', async () => {
  const sylRes = await req('/api/lms/course-syllabi');
  assert.equal(sylRes.r.status, 200);
  assert.ok(sylRes.body.some((s) => s.subject_code === 'PRG301' && s.modules.length >= 1));

  const putSyl = await req('/api/lms/course-syllabi/course_prg301', {
    method: 'PUT',
    body: JSON.stringify({
      overview: 'Updated syllabus overview for recursion & DP',
      linked_runtime: 'python',
      modules: [
        {
          unitNumber: 1,
          unitTitle: 'Recursion & Backtracking Mastery',
          topics: ['Base cases', 'Decision trees'],
          learningOutcomes: ['Solve staircase & subset count problems'],
          weeklyLabSchedule: 'Weeks 1-4',
        },
      ],
    }),
  });
  assert.equal(putSyl.r.status, 200);
  assert.equal(putSyl.body.modules[0].unitTitle, 'Recursion & Backtracking Mastery');

  const noteRes = await req('/api/lms/course-notes', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      title: 'Unit 2: Recursion Lab Manual Test',
      category: 'Lab Manual',
      unit_topic: 'Unit 2: Recursion & Backtracking',
      file_name: 'Unit2_Recursion.pdf',
      file_type: 'pdf',
      extracted_text: 'Recursion with N stairs (1 or 2 steps) and subset sum backtracking counting.',
    }),
  });
  assert.equal(noteRes.r.status, 200);
  assert.equal(noteRes.body.r2_key, 'courses/PRG301/notes/Unit2_Recursion.pdf');
  assert.equal(noteRes.body.indexed_for_ai, true);

  const asgnRes = await req('/api/lms/class-assignments', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      note_id: noteRes.body.id,
      title: 'Recursive Staircase Class Practice',
      description: 'Complete base-case recursive staircase function.',
      max_marks: 50,
    }),
  });
  assert.equal(asgnRes.r.status, 200);

  const studentSubmit = await req(`/api/lms/class-assignments/${asgnRes.body.id}/submit`, {
    method: 'POST',
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
    body: JSON.stringify({ code: 'print(5)' }),
  });
  assert.equal(studentSubmit.r.status, 200);
  assert.equal(studentSubmit.body.status, 'SUBMITTED');
});

test('Notes-grounded AI generator requires note_ids and creates 3 unique sets mapped cleanly to PC-01, PC-02, PC-03, PC-04', async () => {
  const failEmpty = await req('/api/lms/assessments/generate-ai', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      note_ids: [],
      require_notes: true,
      num_sets: 3,
      topic: 'Recursion',
    }),
  });
  assert.equal(failEmpty.r.status, 400);

  const notesList = await req('/api/lms/course-notes?course_id=course_prg301');
  const noteId = notesList.body[0].id;

  const genRes = await req('/api/lms/assessments/generate-ai', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      note_ids: [noteId],
      require_notes: true,
      num_sets: 3,
      topic: 'Recursion & Backtracking',
      difficulty: 'MEDIUM',
      num_test_cases: 4,
    }),
  });
  assert.equal(genRes.r.status, 200);
  assert.equal(genRes.body.sets.length, 3);
  assert.ok(genRes.body.grounded_in.length >= 1);
  for (const s of genRes.body.sets) {
    assert.ok(!/^#{1,6}\s/m.test(s.question.problem_statement), 'Should not contain Markdown # headings');
    assert.ok(!s.question.problem_statement.includes('`'), 'Should not contain raw backticks');
    assert.ok(!s.question.input_output_format.includes('#'), 'I/O format should not contain #');
    assert.ok(!s.question.constraints.includes('#'), 'Constraints should not contain #');
    assert.ok(s.question.problem_statement.includes('Input / Output Format:'));
    assert.ok(s.question.problem_statement.includes('Constraints:'));
  }

  const publishRes = await req('/api/lms/assessments', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      title: 'Station-Distributed Recursion Exam',
      creation_mode: 'AI_TOPIC',
      topic_tags: 'Recursion',
      problem_statement: genRes.body.sets[0].question.problem_statement,
      starter_code: genRes.body.sets[0].question.starter_code,
      total_marks: 100,
      duration_minutes: 60,
      test_cases: genRes.body.sets[0].question.test_cases,
      total_sets: 3,
      grounded_notes: genRes.body.grounded_notes,
      question_sets: genRes.body.sets.map((s) => ({
        set_index: s.set_index,
        questions: [s.question],
      })),
    }),
  });
  assert.equal(publishRes.r.status, 200);
  const assessmentId = publishRes.body.id;

  // Enroll students into course_prg301 first
  for (const [id, name, usn] of [
    ['usr_s1', 'Student One', '24MCA101'],
    ['usr_s2', 'Student Two', '24MCA102'],
    ['usr_s3', 'Student Three', '24MCA103'],
    ['usr_s4', 'Student Four', '24MCA104'],
  ]) {
    await req('/api/lms/courses/course_prg301/enroll', {
      method: 'POST',
      headers: headers(id, 'STUDENT', name, usn),
    });
  }

  // PC-01 -> Set 1
  const s1 = await req(`/api/lms/assessments/${assessmentId}/start`, {
    method: 'POST',
    headers: headers('usr_s1', 'STUDENT', 'Student One', '24MCA101'),
    body: JSON.stringify({ reg_no: '24MCA101', system_no: 'PC-01' }),
  });
  assert.equal(s1.r.status, 200);
  assert.equal(s1.body.assigned_set_index, 1);

  // PC-02 -> Set 2
  const s2 = await req(`/api/lms/assessments/${assessmentId}/start`, {
    method: 'POST',
    headers: headers('usr_s2', 'STUDENT', 'Student Two', '24MCA102'),
    body: JSON.stringify({ reg_no: '24MCA102', system_no: 'PC-02' }),
  });
  assert.equal(s2.r.status, 200);
  assert.equal(s2.body.assigned_set_index, 2);

  // PC-03 -> Set 3
  const s3 = await req(`/api/lms/assessments/${assessmentId}/start`, {
    method: 'POST',
    headers: headers('usr_s3', 'STUDENT', 'Student Three', '24MCA103'),
    body: JSON.stringify({ reg_no: '24MCA103', system_no: 'PC-03' }),
  });
  assert.equal(s3.r.status, 200);
  assert.equal(s3.body.assigned_set_index, 3);

  // PC-04 -> wraps back to Set 1
  const s4 = await req(`/api/lms/assessments/${assessmentId}/start`, {
    method: 'POST',
    headers: headers('usr_s4', 'STUDENT', 'Student Four', '24MCA104'),
    body: JSON.stringify({ reg_no: '24MCA104', system_no: 'PC-04' }),
  });
  assert.equal(s4.r.status, 200);
  assert.equal(s4.body.assigned_set_index, 1);
  assert.notEqual(s1.body.assessment.title, s2.body.assessment.title);

  // Check stations endpoint reflects assigned_set_index for PC-02
  const stationsRes = await req('/api/codearena/stations');
  const pc02 = stationsRes.body.find((st) => st.id === 'PC-02');
  assert.equal(pc02.assigned_set_index, 2);
});

test('AI Document extractor frames multi-question text into editable set cards', async () => {
  const docRes = await req('/api/lms/assessments/extract-document', {
    method: 'POST',
    body: JSON.stringify({
      course_id: 'course_prg301',
      file_name: 'Midterm_Questions.docx',
      num_sets: 3,
      extracted_text: `Question 1: Prefix Array Sum
Compute sum of N numbers.
Input: 5 / 1 2 3 4 5
Output: 15

Question 2: Maximum Element
Find maximum of N integers.
Sample Input: 3 / 4 9 2
Sample Output: 9

Question 3: Recursive Stairs
Ways to climb N steps.
Sample Input: 4
Sample Output: 5`,
    }),
  });
  assert.equal(docRes.r.status, 200);
  assert.equal(docRes.body.questions.length, 3);
  assert.equal(docRes.body.questions[0].set_index, 1);
  assert.equal(docRes.body.questions[1].set_index, 2);
  assert.equal(docRes.body.questions[2].set_index, 3);
});

test('Remote assessment check-in requires Faculty approval before launch and supports AI proctoring event logging', async () => {
  await req('/api/lms/courses/course_prg301/enroll', {
    method: 'POST',
    headers: headers('usr_remote_1', 'STUDENT', 'Remote Student', '24MCA201'),
  });

  // Unapproved remote launch must be blocked
  const blocked = await req('/api/lms/assessments/asmt_prg301_demo/start', {
    method: 'POST',
    headers: headers('usr_remote_1', 'STUDENT', 'Remote Student', '24MCA201'),
    body: JSON.stringify({ assessment_mode: 'REMOTE', system_no: 'REMOTE-PROCTOR' }),
  });
  assert.equal(blocked.r.status, 403);

  // Student submits remote assessment permission request
  const requestRes = await req('/api/lms/assessments/asmt_prg301_demo/remote-request', {
    method: 'POST',
    headers: headers('usr_remote_1', 'STUDENT', 'Remote Student', '24MCA201'),
    body: JSON.stringify({ usn: '24MCA201', reason: 'Off-campus medical leave' }),
  });
  assert.equal(requestRes.r.status, 200);
  assert.equal(requestRes.body.status, 'PENDING');

  // Faculty sees request in proctor queue -> Remote Requests
  const queueRes = await req('/api/lms/faculty/proctor-queue');
  assert.equal(queueRes.r.status, 200);
  const found = (queueRes.body.remote_requests || []).find((x) => x.id === requestRes.body.id);
  assert.ok(found);

  // Faculty approves remote request
  const approveRes = await req(`/api/lms/remote-requests/${requestRes.body.id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ reviewer_note: 'Approved for webcam proctored exam' }),
  });
  assert.equal(approveRes.r.status, 200);
  assert.equal(approveRes.body.status, 'APPROVED');

  // Student can now launch the AI-proctored remote exam
  const launchRes = await req('/api/lms/assessments/asmt_prg301_demo/start', {
    method: 'POST',
    headers: headers('usr_remote_1', 'STUDENT', 'Remote Student', '24MCA201'),
    body: JSON.stringify({ reg_no: '24MCA201', assessment_mode: 'REMOTE', system_no: 'REMOTE-PROCTOR' }),
  });
  assert.equal(launchRes.r.status, 200);
  assert.equal(launchRes.body.assessment_mode, 'REMOTE');

  // AI proctor event logs cleanly
  const evtRes = await req(`/api/lms/attempts/${launchRes.body.attempt_id}/proctor-event`, {
    method: 'POST',
    headers: headers('usr_remote_1', 'STUDENT', 'Remote Student', '24MCA201'),
    body: JSON.stringify({ event_type: 'AI_AUDIO_SPIKE', notes: 'Noise 68 dB warning 1/2' }),
  });
  assert.equal(evtRes.r.status, 200);
  assert.equal(evtRes.body.ok, true);
});

test('All 9 CodeArena IDE runtimes execute cleanly without Python boilerplate mismatch', async () => {
  const samples = [
    ['python', 'print("py-ok")'],
    ['java', 'public class Main { public static void main(String[] a) { System.out.println("java-ok"); } }'],
    ['c', '#include <stdio.h>\nint main(){ printf("c-ok\\n"); return 0; }'],
    ['cpp', '#include <iostream>\nint main(){ std::cout << "cpp-ok\\n"; return 0; }'],
    ['javascript', 'console.log("node-ok");'],
    ['html', '<!doctype html><html><body><h1>OK</h1></body></html>'],
    ['sql', 'CREATE TABLE t(x INT); INSERT INTO t VALUES(42); SELECT x FROM t;'],
    ['php', '<?php\necho "php-ok\\n";\n?>'],
    ['r', 'cat("r-ok\\n")'],
  ];

  for (const [language, sourceCode] of samples) {
    const res = await req('/api/codearena/run', {
      method: 'POST',
      headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
      body: JSON.stringify({ language, sourceCode, customInput: '' }),
    });
    assert.equal(res.r.status, 200, `${language} status should be 200`);
    assert.equal(res.body.exitCode, 0, `${language} exitCode should be 0, got stderr=${res.body.stderr}`);
  }
});

test('C17 starter code prints formatted stdin value instead of literal %s', async () => {
  const cSource = `#include <stdio.h>
#include <string.h>

int main() {
    char input[256];
    if (fgets(input, sizeof(input), stdin) != NULL) {
        input[strcspn(input, "\\r\\n")] = 0;
        printf("Standard Input: %s\\n", input);
    } else {
        printf("CodeArena C17 Sandbox Ready.\\n");
    }
    return 0;
}`;
  const res = await req('/api/codearena/run', {
    method: 'POST',
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
    body: JSON.stringify({ language: 'c', sourceCode: cSource, customInput: 'Arjun\n5\n' }),
  });
  assert.equal(res.r.status, 200);
  assert.equal(res.body.exitCode, 0, `expected exitCode 0, got stderr=${res.body.stderr}`);
  assert.match(res.body.stdout, /Standard Input: Arjun/);
  assert.doesNotMatch(res.body.stdout, /%s/);
  assert.doesNotMatch(res.body.stdout, /CodeArena C17 Sandbox Ready/);
});

test('Practice project rename updates title, rejects blank names, and syncs R2 index manifest', async () => {
  const created = await req('/api/codearena/projects', {
    method: 'POST',
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
    body: JSON.stringify({
      id: 'proj_rename_test',
      projectName: 'Initial Project Name',
      subjectCode: 'PRG301',
      subjectName: 'Python Lab',
      topic: 'Recursion',
      language: 'python',
      languageLabel: 'Python 3.12',
      files: [{ name: 'main.py', content: 'print("hello")' }],
    }),
  });
  assert.equal(created.r.status, 200);
  assert.equal(created.body.r2IndexKey, 'projects/24MCA003/index.json');

  // Reject blank/whitespace-only rename
  const invalidRename = await req('/api/codearena/projects/proj_rename_test', {
    method: 'PATCH',
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
    body: JSON.stringify({ projectName: '   ' }),
  });
  assert.equal(invalidRename.r.status, 400);

  // Rename cleanly
  const renamed = await req('/api/codearena/projects/proj_rename_test', {
    method: 'PATCH',
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
    body: JSON.stringify({ projectName: 'Final Recursive Explorer' }),
  });
  assert.equal(renamed.r.status, 200);
  assert.equal(renamed.body.projectName, 'Final Recursive Explorer');
  assert.equal(renamed.body.r2IndexKey, 'projects/24MCA003/index.json');

  const list = await req('/api/codearena/projects', {
    headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
  });
  const savedItem = list.body.find((p) => p.id === 'proj_rename_test');
  assert.equal(savedItem.projectName, 'Final Recursive Explorer');
});

test('POST /api/codearena/execute evaluates interactive stdin, arithmetic, and if/else for Java, C, C++, PHP, and R', async () => {
  const cases = [
    {
      name: 'Java 21 Scanner arithmetic + if/else',
      language: 'java',
      stdin: 'Saurav 7',
      expected: 'Hi Saurav, doubled = 14',
      forbidden: 'Too small',
      sourceCode: `import java.util.Scanner;
public class Main {
  public static void main(String[] args) {
    Scanner sc = new Scanner(System.in);
    String name = sc.next();
    int num = sc.nextInt();
    if (num > 5) {
      System.out.println("Hi " + name + ", doubled = " + (num * 2));
    } else {
      System.out.println("Too small: " + num);
    }
  }
}`,
    },
    {
      name: 'C17 scanf arithmetic + if/else',
      language: 'c',
      stdin: 'Saurav 7',
      expected: 'Saurav: 14',
      forbidden: 'small',
      sourceCode: `#include <stdio.h>
int main() {
  char name[64];
  int num;
  scanf("%s %d", name, &num);
  if (num >= 5) {
    printf("%s: %d\\n", name, num * 2);
  } else {
    printf("%s: small\\n", name);
  }
  return 0;
}`,
    },
    {
      name: 'C++ 20 cin >> + cout << arithmetic',
      language: 'cpp',
      stdin: 'Saurav 7',
      expected: 'Hello Saurav, doubled=14',
      forbidden: 'error',
      sourceCode: `#include <iostream>
#include <string>
int main() {
  std::string name;
  int num;
  std::cin >> name >> num;
  std::cout << "Hello " << name << ", doubled=" << (num * 2) << std::endl;
  return 0;
}`,
    },
    {
      name: 'PHP 8.3 fgets + explode + echo arithmetic',
      language: 'php',
      stdin: 'Saurav 7',
      expected: 'PHP: Saurav => 14',
      forbidden: '[PHP 8.3 Sandbox]',
      sourceCode: `<?php
$line = trim(fgets(STDIN));
$parts = explode(" ", $line);
$name = $parts[0];
$num = intval($parts[1]);
echo "PHP: $name => " . ($num * 2) . "\\n";
?>`,
    },
    {
      name: 'R readLines + strsplit + sprintf %g formatting',
      language: 'r',
      stdin: 'Saurav 7',
      expected: 'R: Saurav doubled=14',
      forbidden: '%g',
      sourceCode: `lines <- readLines("stdin", warn = FALSE)
tokens <- strsplit(trimws(lines[1]), "\\\\s+")[[1]]
name <- tokens[1]
num <- as.numeric(tokens[2])
cat(sprintf("R: %s doubled=%g\\n", name, num * 2))`,
    },
  ];

  for (const tc of cases) {
    const res = await req('/api/codearena/execute', {
      method: 'POST',
      headers: headers('usr_std_01', 'STUDENT', 'Arjun Kumar', '24MCA003'),
      body: JSON.stringify({ language: tc.language, sourceCode: tc.sourceCode, customInput: tc.stdin }),
    });
    assert.equal(res.r.status, 200, `${tc.name} HTTP 200 expected`);
    assert.equal(res.body.exitCode, 0, `${tc.name} exitCode 0 expected, got stderr=${res.body.stderr}`);
    assert.ok(res.body.stdout.includes(tc.expected), `${tc.name} expected "${tc.expected}", got: ${JSON.stringify(res.body.stdout)}`);
    assert.ok(!res.body.stdout.includes(tc.forbidden), `${tc.name} unexpectedly included "${tc.forbidden}" in: ${JSON.stringify(res.body.stdout)}`);
  }
});

test('Active student sessions API excludes idle stations and syncs Practice & Exam lifecycle live', async () => {
  const initialRes = await req('/api/codearena/active-sessions', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(initialRes.r.status, 200);
  assert.ok(Array.isArray(initialRes.body));
  // Verify NO standby/inactive stations without active student USN/Name appear
  assert.equal(initialRes.body.some((s) => !s.studentUsn && !s.studentName), false);

  // Student starts a Practice session
  const sessionId = 'PRAC_test_saurav_1';
  const startRes = await req('/api/codearena/active-sessions/start', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      sessionId,
      mode: 'PRACTICE',
      stationId: 'Practice',
      subjectCode: 'PRG301',
      language: 'cpp',
      topicOrProblemTitle: 'Graph Traversal Sandbox',
      liveCode: '#include <iostream>\nint main(){ return 0; }',
    }),
  });
  assert.equal(startRes.r.status, 200);

  // Faculty immediately sees Saurav Kumar active with language, USN, and startedAt
  const duringRes = await req('/api/codearena/active-sessions', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  const activeEntry = duringRes.body.find((s) => s.id === sessionId);
  assert.ok(activeEntry, 'Started practice student must appear immediately');
  assert.equal(activeEntry.studentName, 'Saurav Kumar');
  assert.equal(activeEntry.studentUsn, '25PG00086');
  assert.equal(activeEntry.language, 'cpp');
  assert.equal(activeEntry.stationId, 'Practice');
  assert.ok(activeEntry.startedAt);

  // Live code modal inspection works on browser/practice sessions
  const liveCodeRes = await req(`/api/codearena/stations/${encodeURIComponent(sessionId)}/live-code`, {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(liveCodeRes.r.status, 200);
  assert.match(liveCodeRes.body.code, /#include <iostream>/);

  // Student closes Practice session -> card disappears automatically
  const endRes = await req('/api/codearena/active-sessions/end', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({ sessionId }),
  });
  assert.equal(endRes.r.status, 200);

  const afterEndRes = await req('/api/codearena/active-sessions', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(afterEndRes.body.some((s) => s.id === sessionId), false);
});

test('Practice time logs persist both AI Practice and Free Practice sessions and upsert In Progress -> Completed', async () => {
  // 1. AI Practice session starts "In Progress" and completes with test pass rate
  const aiId = 'PLOG_ai_saurav_1';
  const aiStart = await req('/api/codearena/practice-logs', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      id: aiId,
      subjectCode: 'PRG301',
      school: 'School of Engineering (MCA / CS)',
      practiceMode: 'AI Practice',
      language: 'python',
      topicOrProject: 'Recursion & Prefix Sums',
      timeSpentSeconds: 95,
      runsCount: 2,
      testPassRate: 50,
      activeTypingRatio: 82,
      status: 'In Progress',
      timestamp: '2026-12-16T15:00:00.000Z',
    }),
  });
  assert.equal(aiStart.r.status, 200);
  assert.equal(aiStart.body.r2IndexKey, 'practice-logs/25PG00086/index.json');

  const aiDone = await req('/api/codearena/practice-logs', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      id: aiId,
      subjectCode: 'PRG301',
      school: 'School of Engineering (MCA / CS)',
      practiceMode: 'AI Practice',
      language: 'python',
      topicOrProject: 'Recursion & Prefix Sums',
      timeSpentSeconds: 185,
      runsCount: 4,
      testPassRate: 100,
      activeTypingRatio: 88,
      status: 'Completed',
      timestamp: '2026-12-16T15:05:00.000Z',
    }),
  });
  assert.equal(aiDone.r.status, 200);

  // 2. Free Practice session logged with null testPassRate (N/A)
  const freeId = 'PLOG_free_saurav_1';
  const freeRes = await req('/api/codearena/practice-logs', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      id: freeId,
      subjectCode: 'OOP202',
      school: 'School of Engineering',
      practiceMode: 'Free Practice',
      language: 'java',
      topicOrProject: 'Java Streams Sandbox',
      timeSpentSeconds: 240,
      runsCount: 3,
      testPassRate: null,
      activeTypingRatio: 91,
      status: 'Completed',
      timestamp: '2026-12-16T15:10:00.000Z',
    }),
  });
  assert.equal(freeRes.r.status, 200);

  // 3. Faculty ledger retrieves both sorted newest first without duplicate AI entry
  const listRes = await req('/api/codearena/practice-logs', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(listRes.r.status, 200);
  const matchingAi = listRes.body.filter((x) => x.id === aiId);
  assert.equal(matchingAi.length, 1);
  assert.equal(matchingAi[0].status, 'Completed');
  assert.equal(matchingAi[0].testPassRate, 100);
  assert.equal(matchingAi[0].practiceMode, 'AI Practice');

  const matchingFree = listRes.body.find((x) => x.id === freeId);
  assert.ok(matchingFree);
  assert.equal(matchingFree.practiceMode, 'Free Practice');
  assert.equal(matchingFree.language, 'java');
  assert.equal(matchingFree.testPassRate, null);

  const freeIdx = listRes.body.findIndex((x) => x.id === freeId);
  const aiIdx = listRes.body.findIndex((x) => x.id === aiId);
  assert.ok(freeIdx < aiIdx, 'Newer Free Practice entry should appear above older AI Practice entry');
});

test('GET/POST /api/codearena/telemetry removes demo seed rows and syncs active + completed sessions with weighted accuracy', async () => {
  // Confirm zero hardcoded demo time_records rows exist in fresh server
  const timeRecs = await req('/api/codearena/time-records', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(timeRecs.r.status, 200);
  assert.equal(timeRecs.body.some((r) => ['Demo Student', 'Maya Rao', 'Neel Shah', 'Isha Nair'].includes(r.name)), false);

  const sid = 'TEL_exam_saurav_live';
  const startTel = await req('/api/codearena/telemetry', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      sessionId: sid,
      studentName: 'Saurav Kumar',
      usn: '25PG00086',
      mode: 'Exam',
      language: 'python',
      subjectCode: 'PRG301',
      topicOrProject: 'Recursive Fibonacci Exam',
      stationId: 'PC-04',
      activeSeconds: 45,
      idleSeconds: 5,
      runsCount: 1,
      passedTests: 1,
      totalTests: 2,
      status: 'ACTIVE',
    }),
  });
  assert.equal(startTel.r.status, 200);

  const liveGet = await req('/api/codearena/telemetry', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(liveGet.r.status, 200);
  const activeHit = liveGet.body.activeSessions.find((s) => s.id === sid);
  assert.ok(activeHit, 'Active exam telemetry session must appear in activeSessions');
  assert.equal(activeHit.stationId, 'PC-04');

  const logHit = liveGet.body.logs.find((l) => l.id === sid);
  assert.ok(logHit);
  assert.equal(logHit.status, 'In Progress');
  assert.equal(logHit.activeTypingRatio, 90);
  assert.equal(logHit.testPassRate, 50);

  // Transition to Completed -> removed from activeSessions, committed to ledger
  const endTel = await req('/api/codearena/telemetry', {
    method: 'POST',
    headers: headers('usr_saurav_live', 'STUDENT', 'Saurav Kumar', '25PG00086'),
    body: JSON.stringify({
      sessionId: sid,
      studentName: 'Saurav Kumar',
      usn: '25PG00086',
      mode: 'Exam',
      language: 'python',
      subjectCode: 'PRG301',
      topicOrProject: 'Recursive Fibonacci Exam',
      stationId: 'PC-04',
      activeSeconds: 120,
      idleSeconds: 30,
      runsCount: 3,
      passedTests: 2,
      totalTests: 2,
      status: 'Completed',
    }),
  });
  assert.equal(endTel.r.status, 200);

  const finalGet = await req('/api/codearena/telemetry', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(finalGet.body.activeSessions.some((s) => s.id === sid), false);
  const finalLog = finalGet.body.logs.find((l) => l.id === sid);
  assert.ok(finalLog);
  assert.equal(finalLog.status, 'Completed');
  assert.equal(finalLog.practiceMode, 'Exam');
  assert.equal(finalLog.activeTypingRatio, 80);
  assert.equal(finalLog.passedTests, 2);
  assert.equal(finalLog.totalTests, 2);
  assert.equal(finalLog.testPassRate, 100);
});

test('Dynamic real-time notifications cover Faculty & Student events with read-all and clear actions', async () => {
  const headerSource = readFileSync(path.join(process.cwd(), 'src/components/portal/PortalHeader.tsx'), 'utf8');
  assert.equal(headerSource.includes('Biometric Sync Complete'), false);
  assert.equal(headerSource.includes('DPDP Compliance Verified'), false);
  assert.equal(headerSource.includes('8 stations reporting live telemetry'), false);

  // Trigger a faculty session start notification + student course-note notification
  const telRes = await req('/api/codearena/telemetry', {
    method: 'POST',
    headers: headers('usr_std_notif', 'STUDENT', 'Notif Student', '24MCA999'),
    body: JSON.stringify({
      sessionId: `NOTIF_SES_${Date.now()}`,
      studentName: 'Notif Student',
      usn: '24MCA999',
      mode: 'Free Practice',
      language: 'python',
      subjectCode: 'PRG301',
      topicOrProject: 'Notification Verification',
      stationId: 'Practice',
      activeSeconds: 5,
      status: 'ACTIVE',
    }),
  });
  assert.equal(telRes.r.status, 200, `telemetry failed: ${JSON.stringify(telRes.body)}`);

  const noteRes = await req('/api/lms/course-notes', {
    method: 'POST',
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
    body: JSON.stringify({
      course_id: 'course_prg301',
      title: 'Live Sync Unit Notes',
      category: 'Lab Manual',
      unit_topic: 'Unit 5: Dynamic Programming',
      file_name: 'unit5_dp.txt',
      extracted_text: 'Dynamic programming memoization and tabulation examples.',
    }),
  });
  assert.equal(noteRes.r.status, 200, `course-notes failed: ${JSON.stringify(noteRes.body)}`);

  // Allow fire-and-forget async notification inserts to settle briefly
  await new Promise((r) => setTimeout(r, 80));

  const facNotifs = await req('/api/codearena/notifications', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(facNotifs.r.status, 200);
  const sessAlert = facNotifs.body.find((n) => /Notif Student/i.test(n.message || ''));
  assert.ok(sessAlert, `Faculty must receive live session start notification, got: ${JSON.stringify(facNotifs.body)}`);
  assert.equal(sessAlert.targetRoute, 'codearena:time-analysis');
  assert.equal(sessAlert.read, false);

  const stdNotifs = await req('/api/codearena/notifications', {
    headers: headers('usr_std_01', 'STUDENT', 'Saurav Kumar', '25PG00086'),
  });
  assert.equal(stdNotifs.r.status, 200);
  const noteAlert = stdNotifs.body.find((n) => /Live Sync Unit Notes/i.test(n.message || ''));
  assert.ok(noteAlert, 'Student must receive new course note notification');
  assert.equal(noteAlert.targetRoute, 'codearena:practice');

  // Mark all read & clear endpoints
  const readAllRes = await req('/api/codearena/notifications/read-all', {
    method: 'POST',
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(readAllRes.r.status, 200);

  const facAfterReadAll = await req('/api/codearena/notifications', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(facAfterReadAll.body.every((n) => n.read === true), true);

  const clearRes = await req('/api/codearena/notifications', {
    method: 'DELETE',
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(clearRes.r.status, 200);

  const facAfterClear = await req('/api/codearena/notifications', {
    headers: headers('usr_fac_01', 'FACULTY', 'Deepak B', 'CUP2025/00303'),
  });
  assert.equal(facAfterClear.body.length, 0);
});

test('Terminated session UI includes Close/Back controls and appeal resolves via USN + assessment fallback', async () => {
  const examViewSrc = readFileSync(
    path.join(process.cwd(), 'src/modules/team04_codearena/components/StudentExamView.tsx'),
    'utf8'
  );
  assert.equal(examViewSrc.includes('aria-label="Close terminated session screen"'), true);
  assert.equal(examViewSrc.includes('Back to Assessments'), true);
  assert.equal(examViewSrc.includes('Justification sent to Faculty Proctor for review'), true);

  await req('/api/lms/courses/course_prg301/enroll', {
    method: 'POST',
    headers: headers('usr_appeal_test', 'STUDENT', 'Arjun Kumar', '25PG00000'),
  });

  const startRes = await req('/api/lms/assessments/asmt_prg301_demo/start', {
    method: 'POST',
    headers: headers('usr_appeal_test', 'STUDENT', 'Arjun Kumar', '25PG00000'),
    body: JSON.stringify({ reg_no: '25PG00000', system_no: 'PC-05', assessment_mode: 'LAB' }),
  });
  assert.equal(startRes.r.status, 200);
  const realAttemptId = startRes.body.attempt_id;

  const termRes = await req(`/api/lms/attempts/${realAttemptId}/terminate`, {
    method: 'POST',
    headers: headers('usr_appeal_test', 'STUDENT', 'Arjun Kumar', '25PG00000'),
    body: JSON.stringify({
      event_type: 'TAB_SWITCH',
      violation_reason: 'Tab Switch Detected (test)',
      current_code: 'print(1)',
      remaining_seconds: 1200,
    }),
  });
  assert.equal(termRes.r.status, 200);

  // Simulate mismatched local attemptId + different user_id header sharing the same USN + assessment title
  const appealRes = await req('/api/lms/attempts/local-fallback-999/appeal', {
    method: 'POST',
    headers: headers('usr_different_portal', 'STUDENT', 'Arjun Kumar', '25PG00000'),
    body: JSON.stringify({
      appeal_reason: 'Accidental browser focus loss while checking external audio mute.',
      assessment_id: 'asmt_prg301_demo',
      usn: '25PG00000',
      reg_no: '25PG00000',
    }),
  });
  assert.equal(appealRes.r.status, 200, `Expected appeal fallback to succeed, got: ${JSON.stringify(appealRes.body)}`);
  assert.equal(appealRes.body.attempt_id, realAttemptId);
  assert.equal(appealRes.body.appeal_status, 'PENDING');

  const queueRes = await req('/api/lms/faculty/proctor-queue');
  assert.equal(queueRes.r.status, 200);
  const queuedItem = (queueRes.body.terminated_attempts || []).find((a) => a.id === realAttemptId);
  assert.ok(queuedItem);
  assert.equal(queuedItem.appeal_status, 'PENDING');
});
