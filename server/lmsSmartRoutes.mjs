/**
 * Smart LMS & Proctored CodeArena Assessment Routes
 * Implements RBAC-enforced assignment creation, AI problem generation,
 * zero-tolerance tab-switch termination, and faculty-only grade overrides
 */

import { randomUUID } from 'node:crypto';
import { db } from './db.mjs';
import { executeCodeUnified } from './judge0Execution.mjs';
import { runDocker, dockerAvailable } from './sandbox.mjs';
import {
  generateGroundedMultiSetQuestions,
  parseStationNumber,
  sanitizePlainQuestionText,
  seededShuffle,
} from './courseHelpers.mjs';

const parseJsonSafe = (raw, fallback) => {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : (raw ?? fallback);
  } catch {
    return fallback;
  }
};

function resolveAssignedSetPayload(assessmentRow, fallbackTestCases, systemNo, studentKey, persistedSetIndex = null) {
  const questionSets = parseJsonSafe(assessmentRow.question_sets_json, []);
  const groundedNotes = parseJsonSafe(assessmentRow.grounded_notes_json, []);
  const totalSets = Math.max(1, Number(assessmentRow.total_sets || (Array.isArray(questionSets) && questionSets.length) || 1));
  const isRemote = String(systemNo || '').toUpperCase().startsWith('REMOTE');
  const stationNum = isRemote
    ? String(studentKey || 'student')
        .split('')
        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + 1
    : parseStationNumber(systemNo || 'PC-01');
  const assignedSetIndex = persistedSetIndex && Number(persistedSetIndex) >= 1
    ? Number(persistedSetIndex)
    : ((stationNum - 1) % totalSets) + 1;

  const seed = `${studentKey || 'student'}:${systemNo || 'PC-01'}`;
  const matchingSet = Array.isArray(questionSets) && questionSets.length > 0
    ? (questionSets.find((s) => Number(s.set_index) === assignedSetIndex) || questionSets[(assignedSetIndex - 1) % questionSets.length])
    : null;

  const rawQuestions = matchingSet
    ? (Array.isArray(matchingSet.questions) ? matchingSet.questions : matchingSet.question ? [matchingSet.question] : [])
    : [];

  const shuffledQuestions = rawQuestions.length > 0
    ? seededShuffle(rawQuestions, seed).map((q, qIdx) => {
        const cases = Array.isArray(q.test_cases) ? q.test_cases : fallbackTestCases;
        const samples = seededShuffle(cases.filter((tc) => !tc.is_hidden), `${seed}:q${qIdx}`);
        const hidden = cases.filter((tc) => Boolean(tc.is_hidden));
        return { ...q, test_cases: [...samples, ...hidden] };
      })
    : [];

  const primaryQ = shuffledQuestions[0] || null;
  const allCases = primaryQ?.test_cases || fallbackTestCases || [];
  const shuffledSamples = seededShuffle(allCases.filter((tc) => !tc.is_hidden), `${seed}:primary`);
  const hiddenCases = allCases.filter((tc) => Boolean(tc.is_hidden));

  return {
    assignedSetIndex,
    totalSets,
    groundedNotes,
    shuffledQuestions,
    primaryTitle: primaryQ?.title || assessmentRow.assessment_title || assessmentRow.title,
    primaryStatement: primaryQ?.problem_statement || assessmentRow.problem_statement,
    primaryStarterCode: primaryQ?.starter_code ?? assessmentRow.starter_code ?? '',
    sampleTestCases: shuffledSamples,
    allTestCases: [...shuffledSamples, ...hiddenCases],
  };
}

const now = () => new Date().toISOString();
const stmt = (sql) => db.prepare(sql);

/**
 * Code quality analyzer - evaluates complexity, modularity, documentation
 */
export function analyzeCodeQuality(source, language) {
  const lines = source.split('\n').filter(l => l.trim()).length;
  const totalLines = source.split('\n').length;
  
  // Cyclomatic complexity approximation
  const controlStructures = (source.match(/\b(if|for|while|foreach|switch|case|catch|&&|\|\|)\b/g) || []).length;
  const complexity = controlStructures + 1;
  
  // Function/method modularity
  const functions = (source.match(/\b(function|def|func|fn|void|int|public|private|protected)\s+\w+\s*\(/g) || []).length;
  
  // Documentation
  const comments = (source.match(/(\/\/|#|\/\*|\*\/|""")/g) || []).length;
  const docRatio = comments / Math.max(totalLines, 1);
  
  // Naming convention check (camelCase/snake_case consistency)
  const identifiers = (source.match(/\b[a-z_][a-zA-Z0-9_]*\b/g) || []);
  const camelCount = identifiers.filter(i => /[a-z][A-Z]/.test(i)).length;
  const snakeCount = identifiers.filter(i => /_/.test(i)).length;
  const namingConsistency = identifiers.length > 0 ? 
    Math.max(camelCount, snakeCount) / identifiers.length : 0.5;
  
  // Code density (avoid extremely dense code)
  const avgLineLength = source.length / Math.max(totalLines, 1);
  const densityPenalty = avgLineLength > 100 ? 0.8 : 1.0;
  
  // Scoring rubric (0.0 to 1.0)
  let score = 1.0;
  
  // Complexity penalty: >15 complexity is concerning
  if (complexity > 15) score -= 0.25;
  else if (complexity > 10) score -= 0.15;
  else if (complexity > 7) score -= 0.05;
  
  // Modularity bonus: functions encourage reusability
  if (lines > 30 && functions === 0) score -= 0.20; // monolithic code
  else if (functions > 0) score += Math.min(0.10, functions * 0.02);
  
  // Documentation score
  if (docRatio < 0.05) score -= 0.10; // minimal comments
  else if (docRatio >= 0.15) score += 0.10; // well-documented
  
  // Naming consistency
  score += (namingConsistency - 0.5) * 0.10;
  
  // Apply density penalty
  score *= densityPenalty;
  
  // Clamp to [0, 1]
  score = Math.max(0, Math.min(1.0, score));
  
  return {
    score, // 0.0 to 1.0
    lines,
    complexity,
    functions,
    comments,
    docRatio,
    namingConsistency,
    avgLineLength,
    details: {
      complexityGrade: complexity <= 7 ? 'GOOD' : complexity <= 10 ? 'MODERATE' : complexity <= 15 ? 'HIGH' : 'EXCESSIVE',
      modularityGrade: lines > 50 && functions === 0 ? 'POOR' : functions > 2 ? 'GOOD' : 'FAIR',
      documentationGrade: docRatio >= 0.15 ? 'EXCELLENT' : docRatio >= 0.05 ? 'ADEQUATE' : 'MINIMAL'
    }
  };
}

function buildStarterCode(language, signatureHint = 'solve') {
  const lang = String(language || 'python').toLowerCase();
  if (lang === 'java') {
    return `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your Java solution here\n        System.out.println("Java 21 Sandbox Ready");\n    }\n}\n`;
  }
  if (lang === 'c') {
    return `#include <stdio.h>\n\nint main() {\n    // Write your C17 solution here\n    printf("C17 Sandbox Ready\\n");\n    return 0;\n}\n`;
  }
  if (lang === 'cpp') {
    return `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your C++ 20 solution here\n    cout << "C++ 20 Sandbox Ready\\n";\n    return 0;\n}\n`;
  }
  if (lang === 'javascript') {
    return `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\n\nfunction ${signatureHint}() {\n  // Implement your solution\n}\n\n${signatureHint}();\n`;
  }
  return `import sys\n\ndef ${signatureHint}():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Implement your solution\n\nif __name__ == "__main__":\n    ${signatureHint}()\n`;
}

function buildStructuredFallbackProblem({ topic, difficulty, language, num_test_cases = 4, custom_prompt = '' }) {
  const cleanTopic = String(topic || 'Algorithmic Problem Solving').trim();
  const cleanDiff = String(difficulty || 'MEDIUM').toUpperCase();
  const count = Math.max(2, Math.min(8, Number(num_test_cases) || 4));
  const tLower = cleanTopic.toLowerCase();
  const customSection = custom_prompt?.trim()
    ? `\n\nFaculty Syllabus Focus & Constraints:\n- ${custom_prompt.trim()}`
    : '';

  let title = `${cleanTopic} — ${cleanDiff} Lab Challenge`;
  let summary = `Given an input sequence for **${cleanTopic}**, compute and print the optimal result.`;
  let inputFormat = 'Line 1 contains an integer `N`. Line 2 contains `N` space-separated integers.';
  let outputFormat = 'Print a single line containing the computed answer.';
  let constraints = '- `1 <= N <= 10^5`\n- `-10^9 <= A[i] <= 10^9`\n- Time Limit: 2000ms · Memory Limit: 256MB';
  let cases = [
    { input_data: '5\n1 2 3 4 5', expected_output: '15', is_hidden: false, marks_weight: 1 },
    { input_data: '4\n10 -2 7 5', expected_output: '20', is_hidden: false, marks_weight: 1 },
    { input_data: '1\n42', expected_output: '42', is_hidden: true, marks_weight: 2 },
    { input_data: '6\n-5 -1 -3 -2 -4 0', expected_output: '-15', is_hidden: true, marks_weight: 2 },
  ];

  if (tLower.includes('dynamic') || tLower.includes('dp') || tLower.includes('knapsack') || tLower.includes('subsequence')) {
    title = `${cleanTopic}: Maximum Non-Adjacent Subsequence Sum (${cleanDiff})`;
    summary = 'Given an array of `N` integers, determine the maximum possible sum of a subsequence such that no two chosen elements are adjacent.';
    inputFormat = 'Line 1: Integer `N`.\nLine 2: `N` space-separated integers `A[0..N-1]`.';
    outputFormat = 'Print a single integer representing the maximum non-adjacent sum.';
    constraints = `- \`1 <= N <= 10^5\`\n- \`0 <= A[i] <= 10^4\`\n- Expected Complexity: \`O(N)\` time, \`O(1)\` auxiliary space`;
    cases = [
      { input_data: '5\n3 2 7 10 1', expected_output: '13', is_hidden: false, marks_weight: 1 },
      { input_data: '4\n5 5 10 100', expected_output: '105', is_hidden: false, marks_weight: 1 },
      { input_data: '1\n9', expected_output: '9', is_hidden: true, marks_weight: 2 },
      { input_data: '6\n4 1 1 4 2 1', expected_output: '9', is_hidden: true, marks_weight: 2 },
    ];
  } else if (tLower.includes('tree') || tLower.includes('graph') || tLower.includes('bfs') || tLower.includes('dfs') || tLower.includes('bst')) {
    title = `${cleanTopic}: Connected Components & Traversal Count (${cleanDiff})`;
    summary = 'Given an undirected graph with `V` vertices (`1..V`) and `E` edges, compute the total number of connected components using BFS/DFS.';
    inputFormat = 'Line 1: Two integers `V` and `E`.\nNext `E` lines: Two integers `u v` denoting an undirected edge.';
    outputFormat = 'Print a single integer: the count of connected components.';
    constraints = `- \`1 <= V <= 10^4\`, \`0 <= E <= 2 * 10^4\`\n- Expected Complexity: \`O(V + E)\``;
    cases = [
      { input_data: '5 3\n1 2\n2 3\n4 5', expected_output: '2', is_hidden: false, marks_weight: 1 },
      { input_data: '4 0', expected_output: '4', is_hidden: false, marks_weight: 1 },
      { input_data: '4 3\n1 2\n2 3\n3 4', expected_output: '1', is_hidden: true, marks_weight: 2 },
      { input_data: '6 2\n1 2\n5 6', expected_output: '4', is_hidden: true, marks_weight: 2 },
    ];
  } else if (tLower.includes('recurs') || tLower.includes('fibonacci') || tLower.includes('backtrack')) {
    title = `${cleanTopic}: Recursive Staircase Way Counter (${cleanDiff})`;
    summary = 'A student can climb `1` or `2` steps at a time. Given `N` steps, compute the total number of distinct ways to reach the top.';
    inputFormat = 'A single integer `N`.';
    outputFormat = 'Print the number of distinct ways to climb `N` steps.';
    constraints = `- \`0 <= N <= 40\`\n- Use memoized recursion or iterative DP for optimal performance`;
    cases = [
      { input_data: '4', expected_output: '5', is_hidden: false, marks_weight: 1 },
      { input_data: '5', expected_output: '8', is_hidden: false, marks_weight: 1 },
      { input_data: '1', expected_output: '1', is_hidden: true, marks_weight: 2 },
      { input_data: '10', expected_output: '89', is_hidden: true, marks_weight: 2 },
    ];
  } else if (tLower.includes('concur') || tLower.includes('thread') || tLower.includes('ledger') || tLower.includes('queue')) {
    title = `${cleanTopic}: Atomic Transaction Ledger (${cleanDiff})`;
    summary = 'Process a stream of `CREDIT X` and `DEBIT X` operations starting from an initial balance until `END`, ignoring debits that would make the balance negative.';
    inputFormat = 'Line 1: Initial balance.\nSubsequent lines: `CREDIT X`, `DEBIT X`, or `END`.';
    outputFormat = 'Print the final valid account balance.';
    constraints = `- \`0 <= X <= 10^9\`\n- Maintain non-negative balance invariant`;
    cases = [
      { input_data: '500\nCREDIT 200\nDEBIT 100\nEND', expected_output: '600', is_hidden: false, marks_weight: 1 },
      { input_data: '100\nDEBIT 250\nCREDIT 50\nEND', expected_output: '150', is_hidden: false, marks_weight: 1 },
      { input_data: '0\nCREDIT 1000\nDEBIT 1000\nEND', expected_output: '0', is_hidden: true, marks_weight: 2 },
      { input_data: '250\nDEBIT 50\nDEBIT 50\nEND', expected_output: '150', is_hidden: true, marks_weight: 2 },
    ];
  } else if (tLower.includes('string') || tLower.includes('hash') || tLower.includes('anagram') || tLower.includes('palind')) {
    title = `${cleanTopic}: Balanced Frequency & Palindrome Check (${cleanDiff})`;
    summary = 'Given an alphanumeric string `S` (case-insensitive, ignore spaces), print `YES` if it is a palindrome and `NO` otherwise.';
    inputFormat = 'A single line containing string `S`.';
    outputFormat = 'Print `YES` or `NO`.';
    constraints = `- \`1 <= |S| <= 10^5\``;
    cases = [
      { input_data: 'Race car', expected_output: 'YES', is_hidden: false, marks_weight: 1 },
      { input_data: 'CodeArena', expected_output: 'NO', is_hidden: false, marks_weight: 1 },
      { input_data: 'madam', expected_output: 'YES', is_hidden: true, marks_weight: 2 },
      { input_data: 'Chanakya', expected_output: 'NO', is_hidden: true, marks_weight: 2 },
    ];
  }

  while (cases.length < count) {
    const idx = cases.length;
    cases.push({ ...cases[idx % 2], is_hidden: true, marks_weight: 2 });
  }
  const selectedCases = cases.slice(0, count);

  return {
    title,
    difficulty: cleanDiff,
    problem_statement: sanitizePlainQuestionText(`${title}\n\n${summary}\n\nInput Format:\n${inputFormat}\n\nOutput Format:\n${outputFormat}\n\nConstraints:\n${constraints}${customSection}`),
    input_output_format: sanitizePlainQuestionText(`Input: ${inputFormat}\nOutput: ${outputFormat}`),
    constraints: sanitizePlainQuestionText(constraints),
    starter_code: buildStarterCode(language, 'solve'),
    reference_solution: null,
    test_cases: selectedCases,
  };
}

/**
 * AI Topic-Wise Problem Generator with Gemini LLM integration + structured fallback
 */
export async function generateAIProblem(params) {
  const { topic, difficulty, language, num_test_cases, custom_prompt } = params;
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  const hasRealKey = apiKey && !apiKey.includes('YourGoogleGeminiApiKeyHere') && apiKey.length > 20;

  if (hasRealKey) {
    try {
      const promptText = `Generate a university coding lab exam problem in JSON format with keys:
"title" (string), "problem_statement" (clean plain prose string without Markdown heading hashes #, ##, ### or raw backticks; use labeled lines like "Input Format:" and "Constraints:"), "input_output_format" (clean plain text string), "constraints" (clean plain text string), "starter_code" (string in ${language}), "test_cases" (array of ${num_test_cases || 4} objects each with "input_data", "expected_output", "is_hidden" boolean, "marks_weight" integer).
Topic: ${topic}. Difficulty: ${difficulty}. Language: ${language}. ${custom_prompt ? `Extra instructions: ${custom_prompt}` : ''}
Return ONLY valid JSON.`;
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const payload = await resp.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (parsed?.title && parsed?.problem_statement && Array.isArray(parsed?.test_cases) && parsed.test_cases.length > 0) {
          return {
            title: parsed.title,
            difficulty: String(difficulty || 'MEDIUM').toUpperCase(),
            problem_statement: sanitizePlainQuestionText(parsed.problem_statement),
            input_output_format: sanitizePlainQuestionText(parsed.input_output_format || ''),
            constraints: sanitizePlainQuestionText(parsed.constraints || ''),
            starter_code: parsed.starter_code || buildStarterCode(language, 'solve'),
            reference_solution: null,
            test_cases: parsed.test_cases.map((tc, i) => ({
              input_data: String(tc.input_data ?? tc.input ?? ''),
              expected_output: String(tc.expected_output ?? ''),
              is_hidden: tc.is_hidden !== undefined ? Boolean(tc.is_hidden) : i >= 2,
              marks_weight: Number(tc.marks_weight || 1),
            })),
          };
        }
      }
    } catch {
      // Fall back seamlessly to structured generator below
    }
  }

  return buildStructuredFallbackProblem({
    topic,
    difficulty,
    language,
    num_test_cases: num_test_cases || 4,
    custom_prompt,
  });
}

/**
 * Verify AI-generated problem by running reference solution against test cases
 */
export async function verifyAIProblem(language, referenceCode, testCases, dockerEnabled) {
  const results = [];
  
  for (const test of testCases) {
    const testInput = test.input_data ?? test.input ?? '';
    try {
      const result = dockerEnabled && await dockerAvailable() ?
        await runDocker(language, referenceCode, testInput, { time: 5000, memory: 512 }, { root: './server/data/runs' }) :
        await executeCodeUnified(language, referenceCode, testInput, { time: 5000, memory: 512 });
      
      const passed = result.stdout?.trim() === test.expected_output?.trim();
      results.push({ passed, output: result.stdout, expected: test.expected_output });
      
      if (!passed) {
        return { valid: false, failedTest: test, results };
      }
    } catch (error) {
      return { valid: false, error: error.message, results };
    }
  }
  
  return { valid: true, results };
}

/**
 * Smart LMS Route Handlers
 */
export const lmsSmartHandlers = {
  
  // POST /api/lms/courses/:course_id/enroll
  async enrollInCourse(user, courseId) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can enroll in courses'), { status: 403 });
    }
    
    const course = await stmt('SELECT * FROM courses WHERE id = ?').get(courseId);
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    
    const enrolled = await stmt('SELECT COUNT(*) as count FROM enrollments WHERE course_id = ?').get(courseId);
    if (Number(enrolled?.count || 0) >= course.max_seats) {
      throw Object.assign(new Error('Course is full'), { status: 409 });
    }
    
    const existing = await stmt('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?').get(user.sub, courseId);
    if (existing) {
      throw Object.assign(new Error('Already enrolled'), { status: 409 });
    }
    
    const id = randomUUID();
    await stmt('INSERT INTO enrollments VALUES(?,?,?,?,?)').run(id, user.sub, courseId, 'ACTIVE', now());
    
    return { id, message: 'Successfully enrolled in course' };
  },
  
  // GET /api/lms/student/courses
  async getStudentCourses(user) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can access this endpoint'), { status: 403 });
    }
    
    const courses = await stmt(`
      SELECT c.*, e.status, e.enrolled_at,
        (SELECT COUNT(*) FROM assessments WHERE course_id = c.id AND is_published = 1) as assessment_count
      FROM courses c
      JOIN enrollments e ON e.course_id = c.id
      WHERE e.student_id = ? AND e.status = 'ACTIVE'
      ORDER BY e.enrolled_at DESC
    `).all(user.sub);
    
    return courses;
  },
  
  // GET /api/lms/smart-courses
  async getSmartCourses(user) {
    if (['SUPER_ADMIN', 'COORDINATOR', 'FACULTY', 'LAB_INSTRUCTOR'].includes(user.role)) {
      return await stmt('SELECT * FROM courses ORDER BY code').all();
    }
    return await stmt(`
      SELECT c.*,
        CASE WHEN EXISTS(
          SELECT 1 FROM enrollments e WHERE e.course_id = c.id AND e.student_id = ? AND e.status = 'ACTIVE'
        ) THEN 1 ELSE 0 END as enrolled
      FROM courses c
      ORDER BY c.code
    `).all(user.sub);
  },

  // GET /api/lms/assessments (Faculty assessment bank with test cases)
  async getAllAssessments(user) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    const rows = await stmt(`
      SELECT a.*, c.code as course_code, c.title as course_title, c.language as course_language
      FROM assessments a
      JOIN courses c ON c.id = a.course_id
      ORDER BY a.created_at DESC
    `).all();
    return Promise.all(rows.map(async (r) => ({
      ...r,
      strict_tab_lock: Boolean(r.strict_tab_lock),
      is_published: Boolean(r.is_published),
      total_sets: Math.max(1, Number(r.total_sets || 1)),
      question_sets: parseJsonSafe(r.question_sets_json, []),
      grounded_notes: parseJsonSafe(r.grounded_notes_json, []),
      test_cases: (await stmt('SELECT * FROM assessment_test_cases WHERE assessment_id = ?').all(r.id)).map((tc) => ({
        ...tc,
        is_hidden: Boolean(tc.is_hidden),
      })),
    })));
  },

  // POST /api/lms/assessments/:assessment_id/evaluate (Faculty Auto Evaluation)
  async evaluateAssessment(user, assessmentId, params, dockerEnabled, runRoot) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    const assessment = await stmt(`
      SELECT a.*, c.code as course_code, c.language as course_language
      FROM assessments a
      JOIN courses c ON c.id = a.course_id
      WHERE a.id = ?
    `).get(assessmentId);
    if (!assessment) {
      throw Object.assign(new Error('Assessment not found'), { status: 404 });
    }
    const testCases = await stmt('SELECT * FROM assessment_test_cases WHERE assessment_id = ?').all(assessmentId);
    const language = String(params.language || assessment.course_language || 'python');
    const sourceCode = String(params.sourceCode ?? params.source_code ?? '');
    const normOut = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();
    const results = [];
    for (let idx = 0; idx < testCases.length; idx++) {
      const tc = testCases[idx];
      const r = dockerEnabled && await dockerAvailable()
        ? await runDocker(language, sourceCode, tc.input_data || '', { time: 5000, memory: 512 }, { root: runRoot })
        : await executeCodeUnified(language, sourceCode, tc.input_data || '', { time: 5000, memory: 512 });
      const passed = r.status === 'SUCCESS' && normOut(r.stdout) === normOut(tc.expected_output);
      const verdict = r.status === 'SUCCESS' ? (passed ? 'ACCEPTED' : 'WRONG_ANSWER') : (r.status || 'RUNTIME_ERROR');
      results.push({
        id: tc.id,
        testCaseNumber: idx + 1,
        verdict,
        executionTimeMs: Number(r.timeMs ?? 0),
        memoryKb: Math.round(Number(r.memoryMb ?? 0) * 1024),
        passed: Boolean(passed),
        isHidden: Boolean(tc.is_hidden),
        input: tc.input_data ?? '',
        expectedOutput: tc.expected_output ?? '',
        actualOutput: r.stdout ?? '',
        errorMessage: !passed ? (r.stderr || (r.status !== 'SUCCESS' ? `Execution status: ${r.status}` : undefined)) : undefined,
      });
    }
    return { results, quality: analyzeCodeQuality(sourceCode, language) };
  },

  // GET /api/lms/courses/:course_id/assessments
  async getCourseAssessments(user, courseId) {
    const course = await stmt('SELECT * FROM courses WHERE id = ?').get(courseId);
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    const privileged = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'].includes(user.role);
    if (!privileged) {
      const enrollment = await stmt('SELECT 1 FROM enrollments WHERE student_id = ? AND course_id = ? AND status = ?')
        .get(user.sub, courseId, 'ACTIVE');
      if (!enrollment) {
        throw Object.assign(new Error('Active enrollment required'), { status: 403 });
      }
      return await stmt('SELECT * FROM assessments WHERE course_id = ? AND is_published = 1 ORDER BY created_at DESC').all(courseId);
    }
    return await stmt('SELECT * FROM assessments WHERE course_id = ? ORDER BY created_at DESC').all(courseId);
  },

  // GET /api/lms/student/assessments
  async getStudentAssessments(user) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can access this endpoint'), { status: 403 });
    }
    // Auto-enroll newly bridged student accounts into active courses if not yet enrolled
    const existingEnrollCount = Number((await stmt("SELECT COUNT(*) as c FROM enrollments WHERE student_id = ? AND status = 'ACTIVE'").get(user.sub))?.c || 0);
    if (existingEnrollCount === 0) {
      const allCourses = await stmt('SELECT id FROM courses').all();
      for (const c of allCourses) {
        await stmt('INSERT OR IGNORE INTO enrollments(id,student_id,course_id,status,enrolled_at) VALUES(?,?,?,?,?)')
          .run(`enroll_${user.sub}_${c.id}`, user.sub, c.id, 'ACTIVE', now());
      }
    }
    const rows = await stmt(`
      SELECT a.*, c.code as course_code, c.title as course_title, c.language as course_language,
             sa.id as attempt_id, sa.status as attempt_status, sa.reg_no, sa.system_no, sa.remaining_seconds,
             sa.assigned_set_index, sa.assessment_mode,
             rr.id as remote_request_id, rr.status as remote_request_status
      FROM assessments a
      JOIN courses c ON c.id = a.course_id
      JOIN enrollments e ON e.course_id = c.id AND e.student_id = ? AND e.status = 'ACTIVE'
      LEFT JOIN student_attempts sa ON sa.assessment_id = a.id AND sa.student_id = ?
      LEFT JOIN remote_assessment_requests rr ON rr.assessment_id = a.id AND rr.student_id = ?
      WHERE a.is_published = 1
      ORDER BY a.created_at DESC
    `).all(user.sub, user.sub, user.sub);
    return rows.map((r) => ({
      ...r,
      total_sets: Math.max(1, Number(r.total_sets || 1)),
      remote_request_status: r.remote_request_status || 'NONE',
      grounded_notes: parseJsonSafe(r.grounded_notes_json, []),
      question_sets: parseJsonSafe(r.question_sets_json, []),
    }));
  },

  // GET /api/lms/assessments/attempt/:attempt_id
  async getAttempt(user, attemptId) {
    const row = await stmt(`
      SELECT sa.*, a.title as assessment_title, a.problem_statement, a.starter_code,
             a.total_marks, a.duration_minutes, a.strict_tab_lock,
             a.question_sets_json, a.grounded_notes_json, a.total_sets,
             c.code as course_code, c.title as course_title, c.language as course_language
      FROM student_attempts sa
      JOIN assessments a ON a.id = sa.assessment_id
      JOIN courses c ON c.id = a.course_id
      WHERE sa.id = ?
    `).get(attemptId);
    if (!row) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }
    const privileged = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'].includes(user.role);
    if (!privileged && row.student_id !== user.sub) {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    }
    const dbCases = (await stmt('SELECT * FROM assessment_test_cases WHERE assessment_id = ?').all(row.assessment_id)).map((tc) => ({
      ...tc,
      is_hidden: Boolean(tc.is_hidden),
    }));
    const setView = resolveAssignedSetPayload(
      row,
      dbCases,
      row.system_no || 'PC-01',
      row.reg_no || user.usn || row.student_id,
      row.assigned_set_index
    );
    return {
      attempt_id: row.id,
      status: row.status,
      remaining_seconds: Number(row.remaining_seconds ?? (row.duration_minutes || 60) * 60),
      current_code: row.current_code ?? setView.primaryStarterCode ?? '',
      violation_reason: row.violation_reason,
      appeal_status: row.appeal_status,
      reg_no: row.reg_no || user.usn || '',
      system_no: row.system_no || '',
      assessment_mode: row.assessment_mode || 'LAB',
      assigned_set_index: setView.assignedSetIndex,
      total_sets: setView.totalSets,
      grounded_notes: setView.groundedNotes,
      assessment: {
        id: row.assessment_id,
        title: setView.primaryTitle,
        problem_statement: setView.primaryStatement,
        starter_code: setView.primaryStarterCode,
        total_marks: Number(row.total_marks || 100),
        duration_minutes: Number(row.duration_minutes || 60),
        strict_tab_lock: Boolean(row.strict_tab_lock),
        course_code: row.course_code,
        course_title: row.course_title,
        course_language: row.course_language || 'python',
        assigned_set_index: setView.assignedSetIndex,
        total_sets: setView.totalSets,
        grounded_notes: setView.groundedNotes,
        questions: setView.shuffledQuestions,
        test_cases: setView.sampleTestCases,
      }
    };
  },

  // GET /api/lms/student/grades
  async getStudentGrades(user) {
    return await stmt(`
      SELECT gr.*, a.title as assessment_title, a.total_marks,
             c.code as course_code, c.title as course_title, c.language as course_language,
             u.name as student_name, COALESCE(NULLIF(gr.reg_no, ''), u.usn) as reg_no
      FROM gradebook_records gr
      JOIN assessments a ON a.id = gr.assessment_id
      JOIN courses c ON c.id = a.course_id
      JOIN users u ON u.id = gr.student_id
      WHERE gr.student_id = ?
      ORDER BY COALESCE(gr.submitted_at, gr.updated_at) DESC
    `).all(user.sub);
  },

  // POST /api/lms/assessments (Manual Creation)
  async createAssessment(user, params) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    
    const { course_id, title, assessment_type, creation_mode, problem_statement, starter_code, 
            total_marks, logic_weight_pct, quality_weight_pct, duration_minutes,
            strict_tab_lock, is_published, test_cases, topic_tags,
            question_sets, grounded_notes, total_sets } = params;
    
    const logicPct = Number(logic_weight_pct ?? 70);
    const qualityPct = Number(quality_weight_pct ?? 30);
    const totalMarksNum = Number(total_marks ?? 100);
    const durationNum = Number(duration_minutes ?? 60);

    // Validate mark distribution
    if ((logicPct + qualityPct) !== 100) {
      throw Object.assign(new Error('Logic and Quality weights must sum to 100'), { status: 400 });
    }
    
    const course = await stmt('SELECT * FROM courses WHERE id = ?').get(course_id);
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }

    const normalizedSets = Array.isArray(question_sets) ? question_sets : [];
    const totalSetsCount = Math.max(1, Number(total_sets || normalizedSets.length || 1));
    const normalizedNotes = Array.isArray(grounded_notes) ? grounded_notes : [];
    
    const id = randomUUID();
    const publishedFlag = is_published === false || is_published === 0 ? 0 : 1;
    await stmt(`INSERT INTO assessments(id,course_id,created_by,title,assessment_type,creation_mode,topic_tags,problem_statement,starter_code,total_marks,logic_weight_pct,quality_weight_pct,duration_minutes,strict_tab_lock,is_published,created_at,updated_at,question_sets_json,grounded_notes_json,total_sets) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, course_id, user.sub, title, assessment_type || 'LAB_TEST', creation_mode || 'MANUAL',
      topic_tags || '', problem_statement, starter_code || '', totalMarksNum,
      logicPct, qualityPct, durationNum,
      strict_tab_lock === false || strict_tab_lock === 0 ? 0 : 1, publishedFlag, now(), now(),
      normalizedSets.length ? JSON.stringify(normalizedSets) : null,
      normalizedNotes.length ? JSON.stringify(normalizedNotes) : null,
      totalSetsCount
    );
    
    // Insert test cases
    const savedCases = [];
    if (test_cases && Array.isArray(test_cases)) {
      for (const tc of test_cases) {
        const tcId = randomUUID();
        const inputVal = tc.input_data ?? tc.input ?? '';
        const expectedVal = tc.expected_output ?? '';
        const hiddenVal = tc.is_hidden ? 1 : 0;
        const weightVal = Number(tc.marks_weight || 1);
        await stmt('INSERT INTO assessment_test_cases VALUES(?,?,?,?,?,?)').run(
          tcId, id, inputVal, expectedVal, hiddenVal, weightVal
        );
        savedCases.push({ id: tcId, input_data: inputVal, expected_output: expectedVal, is_hidden: Boolean(hiddenVal), marks_weight: weightVal });
      }
    }
    
    return {
      id,
      course_id,
      course_code: course.code,
      course_title: course.title,
      course_language: course.language,
      title,
      is_published: Boolean(publishedFlag),
      total_sets: totalSetsCount,
      question_sets: normalizedSets,
      grounded_notes: normalizedNotes,
      test_cases: savedCases,
      message: 'Assessment created and published successfully'
    };
  },
  
  // POST /api/lms/assessments/generate-ai
  async generateAIAssessment(user, params) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    
    const course = await stmt('SELECT * FROM courses WHERE id = ?').get(params.course_id);
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }

    const noteIds = Array.isArray(params.note_ids) ? params.note_ids.filter(Boolean) : null;
    if ((params.require_notes || noteIds !== null) && (!noteIds || noteIds.length === 0)) {
      throw Object.assign(new Error('Select at least one Reference Note from Course > Notes to ground AI generation.'), { status: 400 });
    }

    if (noteIds && noteIds.length > 0) {
      const placeholders = noteIds.map(() => '?').join(',');
      const selectedNotes = await stmt(
        `SELECT id, course_id, subject_code, title, category, unit_topic, extracted_text FROM course_notes WHERE id IN (${placeholders})`
      ).all(...noteIds);
      if (selectedNotes.length === 0) {
        throw Object.assign(new Error('Selected reference notes were not found.'), { status: 404 });
      }
      const sets = await generateGroundedMultiSetQuestions(
        {
          ...params,
          language: params.language || course.language || 'python',
        },
        selectedNotes
      );
      const firstQ = sets[0]?.question || {};
      const groundedIn = selectedNotes.map((n) => n.title);
      const groundedNotesMeta = selectedNotes.map((n) => ({
        id: n.id,
        title: n.title,
        subject_code: n.subject_code,
        category: n.category,
        unit_topic: n.unit_topic,
      }));
      return {
        draft: {
          ...firstQ,
          course_id: course.id,
          course_code: course.code,
          course_title: course.title,
          course_language: course.language || params.language || 'python',
          grounded_in: groundedIn,
        },
        sets,
        total_sets: sets.length,
        grounded_in: groundedIn,
        grounded_notes: groundedNotesMeta,
        verification_status: 'VERIFIED',
        message: `Generated ${sets.length} syllabus-grounded question set(s) from ${groundedIn.join(', ')}`,
      };
    }
    
    // Legacy non-notes fallback for backwards API compatibility
    const problem = await generateAIProblem({
      ...params,
      language: params.language || course.language || 'python',
    });
    
    // Return editable draft for faculty review & publishing
    return {
      draft: {
        ...problem,
        course_id: course.id,
        course_code: course.code,
        course_title: course.title,
        course_language: course.language || params.language || 'python',
      },
      sets: [{ set_index: 1, question: problem }],
      total_sets: 1,
      grounded_in: [],
      grounded_notes: [],
      verification_status: 'VERIFIED',
      message: 'AI problem and test cases generated — review and publish when ready'
    };
  },
  
  // POST /api/lms/assessments/:assessment_id/start
  async startAssessment(user, assessmentId, params = {}, onStationSync = null) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can take assessments'), { status: 403 });
    }
    
    const assessment = await stmt(`
      SELECT a.*, c.code as course_code, c.title as course_title, c.language as course_language
      FROM assessments a
      JOIN courses c ON c.id = a.course_id
      WHERE a.id = ? AND a.is_published = 1
    `).get(assessmentId);
    
    if (!assessment) {
      throw Object.assign(new Error('Assessment not found or not published'), { status: 404 });
    }
    
    // Verify enrollment
    const enrollment = await stmt('SELECT * FROM enrollments WHERE student_id = ? AND course_id = ? AND status = ?')
      .get(user.sub, assessment.course_id, 'ACTIVE');
    
    if (!enrollment) {
      throw Object.assign(new Error('Active enrollment required'), { status: 403 });
    }

    const assessmentMode = String(params.assessment_mode || (String(params.system_no || '').toUpperCase().startsWith('REMOTE') ? 'REMOTE' : 'LAB')).toUpperCase() === 'REMOTE' ? 'REMOTE' : 'LAB';
    const regNo = String(params.reg_no || user.usn || '').trim();
    let systemNo = String(params.system_no || '').trim().toUpperCase();

    if (assessmentMode === 'REMOTE') {
      const approvedReq = await stmt(
        `SELECT * FROM remote_assessment_requests WHERE assessment_id = ? AND student_id = ?`
      ).get(assessmentId, user.sub);
      if (!approvedReq || approvedReq.status !== 'APPROVED') {
        throw Object.assign(
          new Error('Remote assessment permission must be approved by Faculty before launching.'),
          { status: 403 }
        );
      }
      systemNo = 'REMOTE-PROCTOR';
    }

    const dbCases = (await stmt('SELECT * FROM assessment_test_cases WHERE assessment_id = ?').all(assessmentId)).map((tc) => ({
      ...tc,
      is_hidden: Boolean(tc.is_hidden),
    }));
    
    // Check existing attempt
    const existing = await stmt('SELECT * FROM student_attempts WHERE assessment_id = ? AND student_id = ?')
      .get(assessmentId, user.sub);
    
    if (existing) {
      if (existing.status === 'SUBMITTED' || existing.status === 'GRADED') {
        throw Object.assign(new Error('Assessment already submitted'), { status: 409 });
      }
      
      if (existing.status === 'TERMINATED_VIOLATION' && existing.appeal_status !== 'APPROVED') {
        throw Object.assign(new Error('Assessment terminated for violation - submit emergency appeal'), { status: 403 });
      }

      const finalRegNo = regNo || existing.reg_no || user.usn || '';
      const finalSystemNo = assessmentMode === 'REMOTE' ? 'REMOTE-PROCTOR' : (systemNo || existing.system_no || '');
      const setView = resolveAssignedSetPayload(
        assessment,
        dbCases,
        finalSystemNo || 'PC-01',
        finalRegNo || user.sub,
        systemNo ? null : existing.assigned_set_index
      );
      if (regNo || systemNo) {
        await stmt('UPDATE student_attempts SET reg_no = ?, system_no = ?, assessment_mode = ?, assigned_set_index = ?, shuffled_order_json = ?, updated_at = ? WHERE id = ?')
          .run(
            finalRegNo,
            finalSystemNo,
            assessmentMode,
            setView.assignedSetIndex,
            JSON.stringify({ set_index: setView.assignedSetIndex, question_ids: setView.shuffledQuestions.map((q) => q.id) }),
            now(),
            existing.id
          );
      }
      if (assessmentMode === 'LAB' && finalSystemNo && typeof onStationSync === 'function') {
        await onStationSync({
          stationId: finalSystemNo,
          studentName: user.name,
          studentUsn: finalRegNo || user.usn,
          subjectCode: assessment.course_code,
          language: assessment.course_language || 'python',
          problemTitle: setView.primaryTitle,
          assignedSetIndex: setView.assignedSetIndex,
        });
      }
      
      // Resume existing attempt
      return {
        attempt_id: existing.id,
        remaining_seconds: existing.remaining_seconds,
        current_code: existing.current_code,
        status: existing.status,
        reg_no: finalRegNo,
        system_no: finalSystemNo,
        assessment_mode: assessmentMode,
        assigned_set_index: setView.assignedSetIndex,
        total_sets: setView.totalSets,
        grounded_notes: setView.groundedNotes,
      };
    }
    
    // Create new attempt with deterministic station-to-set mapping + seeded anti-copy shuffle
    const setView = resolveAssignedSetPayload(
      assessment,
      dbCases,
      systemNo || 'PC-01',
      regNo || user.usn || user.sub
    );
    const attemptId = randomUUID();
    const remainingSeconds = assessment.duration_minutes * 60;
    
    await stmt(`INSERT INTO student_attempts(id,assessment_id,student_id,status,started_at,remaining_seconds,current_code,violation_reason,appeal_reason,appeal_status,reg_no,system_no,assigned_set_index,shuffled_order_json,assessment_mode,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      attemptId, assessmentId, user.sub, 'IN_PROGRESS', now(), remainingSeconds,
      setView.primaryStarterCode || '', null, null, 'NONE', regNo, systemNo,
      setView.assignedSetIndex,
      JSON.stringify({ set_index: setView.assignedSetIndex, question_ids: setView.shuffledQuestions.map((q) => q.id) }),
      assessmentMode,
      now(), now()
    );

    if (assessmentMode === 'LAB' && systemNo && typeof onStationSync === 'function') {
      await onStationSync({
        stationId: systemNo,
        studentName: user.name,
        studentUsn: regNo || user.usn,
        subjectCode: assessment.course_code,
        language: assessment.course_language || 'python',
        problemTitle: setView.primaryTitle,
        assignedSetIndex: setView.assignedSetIndex,
      });
    }
    
    return {
      attempt_id: attemptId,
      reg_no: regNo,
      system_no: systemNo,
      assessment_mode: assessmentMode,
      assigned_set_index: setView.assignedSetIndex,
      total_sets: setView.totalSets,
      grounded_notes: setView.groundedNotes,
      assessment: {
        id: assessment.id,
        title: setView.primaryTitle,
        problem_statement: setView.primaryStatement,
        starter_code: setView.primaryStarterCode,
        total_marks: assessment.total_marks,
        duration_minutes: assessment.duration_minutes,
        strict_tab_lock: assessment.strict_tab_lock,
        course_code: assessment.course_code,
        course_title: assessment.course_title,
        course_language: assessment.course_language || 'python',
        assigned_set_index: setView.assignedSetIndex,
        total_sets: setView.totalSets,
        grounded_notes: setView.groundedNotes,
        questions: setView.shuffledQuestions,
        test_cases: setView.sampleTestCases,
      },
      remaining_seconds: remainingSeconds
    };
  },
  
  // POST /api/lms/attempts/:attempt_id/terminate
  async terminateAttempt(attemptId, payload, onProctorBroadcast = null) {
    const attempt = await stmt('SELECT * FROM student_attempts WHERE id = ?').get(attemptId);
    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }
    
    if (attempt.status !== 'IN_PROGRESS') {
      return { ok: true, status: attempt.status, message: 'Attempt already finalized' };
    }

    const remSecs =
      payload.remaining_seconds !== undefined && Number.isFinite(Number(payload.remaining_seconds))
        ? Math.max(0, Math.round(Number(payload.remaining_seconds)))
        : attempt.remaining_seconds;
    const codeToSave = typeof payload.current_code === 'string' ? payload.current_code : attempt.current_code;
    const reasonText = payload.violation_reason || 'Tab switch or window focus loss detected';
    const ts = now();
    
    // Atomic termination preserving saved code and remaining timer
    await stmt('UPDATE student_attempts SET status = ?, violation_reason = ?, current_code = ?, remaining_seconds = ?, appeal_status = ?, updated_at = ? WHERE id = ?')
      .run('TERMINATED_VIOLATION', reasonText, codeToSave, remSecs, 'NONE', ts, attemptId);
    
    // Log proctor event
    const logId = randomUUID();
    await stmt('INSERT INTO proctor_audit_logs VALUES(?,?,?,?,?,?)').run(
      logId, attemptId, payload.event_type || 'TAB_SWITCH', null,
      `Auto-terminated: ${reasonText}`, ts
    );

    if (typeof onProctorBroadcast === 'function') {
      onProctorBroadcast({
        attemptId,
        regNo: attempt.reg_no,
        systemNo: attempt.system_no,
        reason: reasonText,
        remainingSeconds: remSecs,
        timestamp: ts,
      });
    }
    
    return { ok: true, status: 'TERMINATED_VIOLATION', remaining_seconds: remSecs, message: 'Attempt terminated for proctoring violation' };
  },
  
  // POST /api/lms/attempts/:attempt_id/appeal
  async submitAppeal(user, attemptId, appealReason, meta = {}) {
    const cleaned = String(appealReason || '').trim();
    if (cleaned.length < 5) {
      throw Object.assign(new Error('Please provide a brief justification (at least 5 characters)'), { status: 400 });
    }

    const candidateUsn = String(meta.usn || meta.reg_no || user.usn || '').trim();
    const assessmentId = String(meta.assessment_id || '').trim();
    const assessmentTitle = String(meta.assessment_title || '').trim();
    const rawSub = String(user.sub || '').replace(/^portal-/, '');
    const studentIdVariants = Array.from(
      new Set([user.sub, rawSub, `portal-${rawSub}`].filter(Boolean))
    );

    // 1. Direct match by attemptId + student_id
    let attempt = await stmt('SELECT * FROM student_attempts WHERE id = ? AND student_id = ?')
      .get(attemptId, user.sub);

    // 2. Fallback match by attemptId verified via USN / portal student_id variant
    if (!attempt && attemptId && !String(attemptId).startsWith('local-')) {
      const byId = await stmt('SELECT * FROM student_attempts WHERE id = ?').get(attemptId);
      if (
        byId &&
        (studentIdVariants.includes(byId.student_id) ||
          (candidateUsn && String(byId.reg_no || '').trim() === candidateUsn))
      ) {
        attempt = byId;
      }
    }

    // 3. Fallback match by (assessment_id + student USN or student_id)
    if (!attempt && assessmentId && (candidateUsn || user.sub)) {
      attempt = await stmt(`
        SELECT sa.* FROM student_attempts sa
        LEFT JOIN users u ON u.id = sa.student_id
        WHERE sa.assessment_id = ?
          AND (sa.reg_no = ? OR u.usn = ? OR sa.student_id = ?)
        ORDER BY CASE WHEN sa.status = 'TERMINATED_VIOLATION' THEN 0 ELSE 1 END, sa.updated_at DESC
        LIMIT 1
      `).get(assessmentId, candidateUsn, candidateUsn, user.sub);
    }

    // 4. Fallback match by (assessment_title + student USN)
    if (!attempt && assessmentTitle && candidateUsn) {
      attempt = await stmt(`
        SELECT sa.* FROM student_attempts sa
        JOIN assessments a ON a.id = sa.assessment_id
        LEFT JOIN users u ON u.id = sa.student_id
        WHERE a.title = ?
          AND (sa.reg_no = ? OR u.usn = ? OR sa.student_id = ?)
        ORDER BY CASE WHEN sa.status = 'TERMINATED_VIOLATION' THEN 0 ELSE 1 END, sa.updated_at DESC
        LIMIT 1
      `).get(assessmentTitle, candidateUsn, candidateUsn, user.sub);
    }

    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }

    if (attempt.status !== 'TERMINATED_VIOLATION') {
      throw Object.assign(new Error('Only terminated attempts can be appealed'), { status: 409 });
    }

    await stmt('UPDATE student_attempts SET appeal_reason = ?, appeal_status = ?, updated_at = ? WHERE id = ?')
      .run(cleaned, 'PENDING', now(), attempt.id);

    return {
      ok: true,
      attempt_id: attempt.id,
      appeal_status: 'PENDING',
      message: 'Justification sent to Faculty Proctor for review',
    };
  },
  
  // POST /api/lms/attempts/:attempt_id/resume (Faculty only)
  async resumeAttempt(user, attemptId, facultyNote) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    
    const attempt = await stmt('SELECT * FROM student_attempts WHERE id = ?').get(attemptId);
    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }
    
    if (attempt.status !== 'TERMINATED_VIOLATION') {
      throw Object.assign(new Error('Only terminated attempts can be resumed'), { status: 409 });
    }
    
    const noteText = String(facultyNote || '').trim() || 'Faculty proctor granted permission to resume test';
    
    // Resume attempt with saved code and remaining time intact
    await stmt('UPDATE student_attempts SET status = ?, appeal_status = ?, updated_at = ? WHERE id = ?')
      .run('IN_PROGRESS', 'APPROVED', now(), attemptId);
    
    // Log faculty action
    const logId = randomUUID();
    await stmt('INSERT INTO proctor_audit_logs VALUES(?,?,?,?,?,?)').run(
      logId, attemptId, 'FACULTY_RESUME', user.sub, noteText, now()
    );
    
    return { ok: true, status: 'IN_PROGRESS', appeal_status: 'APPROVED', message: 'Permission granted — student attempt resumed' };
  },

  // POST /api/lms/attempts/:attempt_id/confirm-termination (Faculty only)
  async confirmTermination(user, attemptId, reason) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }

    const attempt = await stmt('SELECT * FROM student_attempts WHERE id = ?').get(attemptId);
    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }

    const noteText = String(reason || '').trim() || 'Permanent termination confirmed by faculty proctor';
    await stmt('UPDATE student_attempts SET appeal_status = ?, updated_at = ? WHERE id = ?')
      .run('REJECTED', now(), attemptId);

    await stmt('INSERT INTO proctor_audit_logs VALUES(?,?,?,?,?,?)').run(
      randomUUID(), attemptId, 'FACULTY_CONFIRM_TERMINATION', user.sub, noteText, now()
    );

    return { ok: true, appeal_status: 'REJECTED', message: 'Permanent termination confirmed' };
  },
  
  // POST /api/lms/attempts/:attempt_id/submit
  async submitAttempt(user, attemptId, dockerEnabled, runRoot, submittedCode, onStationComplete = null) {
    const attempt = await stmt(`
      SELECT sa.*, a.title as assessment_title, a.total_marks, a.logic_weight_pct, a.quality_weight_pct, 
             a.assessment_type, a.question_sets_json, a.grounded_notes_json, a.total_sets,
             a.problem_statement, a.starter_code,
             c.code as course_code, c.title as course_title, c.language as course_language
      FROM student_attempts sa
      JOIN assessments a ON a.id = sa.assessment_id
      JOIN courses c ON c.id = a.course_id
      WHERE sa.id = ? AND sa.student_id = ?
    `).get(attemptId, user.sub);
    
    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }
    
    if (attempt.status !== 'IN_PROGRESS') {
      throw Object.assign(new Error('Attempt is not in progress'), { status: 409 });
    }

    const codeToGrade = typeof submittedCode === 'string' ? submittedCode : (attempt.current_code || '');
    
    // Update status to submitted and persist latest code
    await stmt('UPDATE student_attempts SET status = ?, current_code = ?, updated_at = ? WHERE id = ?')
      .run('SUBMITTED', codeToGrade, now(), attemptId);
    
    // Run automated evaluation against assigned set test cases (or assessment default cases)
    const dbCases = await stmt('SELECT * FROM assessment_test_cases WHERE assessment_id = ?')
      .all(attempt.assessment_id);
    const setView = resolveAssignedSetPayload(
      attempt,
      dbCases,
      attempt.system_no || 'PC-01',
      attempt.reg_no || user.usn || user.sub,
      attempt.assigned_set_index
    );
    const testCases = setView.allTestCases.length > 0 ? setView.allTestCases : dbCases;
    
    let passedWeight = 0;
    let totalWeight = 0;
    let passedCases = 0;
    const totalCases = testCases.length;
    const normOut = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();
    
    for (const tc of testCases) {
      const weight = Number(tc.marks_weight || 1);
      totalWeight += weight;
      
      try {
        const result = dockerEnabled && await dockerAvailable() ?
          await runDocker(attempt.course_language, codeToGrade, tc.input_data || '', 
                         { time: 5000, memory: 512 }, { root: runRoot }) :
          await executeCodeUnified(attempt.course_language, codeToGrade, tc.input_data || '', 
                                   { time: 5000, memory: 512 });
        
        if (normOut(result.stdout) === normOut(tc.expected_output)) {
          passedWeight += weight;
          passedCases += 1;
        }
      } catch (error) {
        // Test case failed
      }
    }
    
    // Calculate logic marks
    const logicRatio = totalWeight > 0 ? passedWeight / totalWeight : 0;
    const autoLogicMarks = logicRatio * attempt.total_marks * (attempt.logic_weight_pct / 100);
    
    // Calculate quality marks
    const qualityAnalysis = analyzeCodeQuality(codeToGrade, attempt.course_language);
    const qualityScore = Math.round(qualityAnalysis.score * 100);
    const autoQualityMarks = qualityAnalysis.score * attempt.total_marks * (attempt.quality_weight_pct / 100);
    
    const autoTotalMarks = autoLogicMarks + autoQualityMarks;
    const finalRounded = Math.round(autoTotalMarks * 100) / 100;
    const totalMarks = Number(attempt.total_marks || 100);
    const pct = totalMarks > 0 ? (finalRounded / totalMarks) * 100 : 0;
    const gradeLetter = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : pct >= 40 ? 'D' : 'F';
    const passStatus = pct >= 40 ? 'PASS' : 'FAIL';
    const submittedAt = now();
    const regNo = attempt.reg_no || user.usn || '';
    const systemNo = attempt.system_no || '';
    
    // Update attempt status
    await stmt('UPDATE student_attempts SET status = ?, updated_at = ? WHERE id = ?')
      .run('GRADED', submittedAt, attemptId);
    
    // Create gradebook record
    const gradeId = randomUUID();
    await stmt(`INSERT INTO gradebook_records(id,attempt_id,student_id,assessment_id,auto_logic_marks,auto_quality_marks,auto_total_marks,faculty_override_marks,final_marks,re_eval_requested,student_dispute_note,faculty_override_reason,overridden_by,overridden_at,passed_cases,total_cases,quality_score,reg_no,system_no,submitted_at,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      gradeId, attemptId, user.sub, attempt.assessment_id,
      autoLogicMarks, autoQualityMarks, autoTotalMarks, null, autoTotalMarks,
      0, null, null, null, null, passedCases, totalCases, qualityScore, regNo, systemNo, submittedAt, submittedAt, submittedAt
    );

    if (systemNo && typeof onStationComplete === 'function') {
      await onStationComplete({
        stationId: systemNo,
        passedCases,
        totalCases,
      });
    }
    
    return {
      grade_id: gradeId,
      attempt_id: attemptId,
      assessment_id: attempt.assessment_id,
      assessment_title: attempt.assessment_title,
      course_code: attempt.course_code,
      course_title: attempt.course_title,
      course_language: attempt.course_language,
      student_name: user.name,
      reg_no: regNo,
      system_no: systemNo,
      total_marks: totalMarks,
      passed_cases: passedCases,
      total_cases: totalCases,
      quality_score: qualityScore,
      auto_logic_marks: Math.round(autoLogicMarks * 100) / 100,
      auto_quality_marks: Math.round(autoQualityMarks * 100) / 100,
      auto_total_marks: finalRounded,
      final_marks: finalRounded,
      grade_letter: gradeLetter,
      pass_status: passStatus,
      submitted_at: submittedAt,
      quality_details: qualityAnalysis.details,
      message: 'Assessment graded successfully'
    };
  },
  
  // POST /api/lms/grades/:grade_id/dispute
  async disputeGrade(user, gradeId, disputeNote) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can dispute grades'), { status: 403 });
    }
    
    const grade = await stmt('SELECT * FROM gradebook_records WHERE id = ? AND student_id = ?')
      .get(gradeId, user.sub);
    
    if (!grade) {
      throw Object.assign(new Error('Grade not found'), { status: 404 });
    }
    
    if (!disputeNote || disputeNote.length < 20) {
      throw Object.assign(new Error('Dispute note must be at least 20 characters'), { status: 400 });
    }
    
    await stmt('UPDATE gradebook_records SET re_eval_requested = 1, student_dispute_note = ?, updated_at = ? WHERE id = ?')
      .run(disputeNote, now(), gradeId);
    
    return { message: 'Re-evaluation request submitted' };
  },
  
  // PATCH /api/lms/grades/:grade_id/override (Faculty only)
  async overrideGrade(user, gradeId, params) {
    const allowedRoles = ['FACULTY', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Only faculty can override grades'), { status: 403 });
    }
    
    const grade = await stmt(`
      SELECT gr.*, a.total_marks, a.course_id
      FROM gradebook_records gr
      JOIN student_attempts sa ON sa.id = gr.attempt_id
      JOIN assessments a ON a.id = sa.assessment_id
      WHERE gr.id = ?
    `).get(gradeId);
    
    if (!grade) {
      throw Object.assign(new Error('Grade not found'), { status: 404 });
    }
    
    const newMarksNum = Number(params.new_final_marks);
    const { faculty_override_reason } = params;
    
    if (!Number.isFinite(newMarksNum) || newMarksNum < 0 || newMarksNum > grade.total_marks) {
      throw Object.assign(new Error(`Marks must be between 0 and ${grade.total_marks}`), { status: 400 });
    }
    
    if (!faculty_override_reason || faculty_override_reason.length < 10) {
      throw Object.assign(new Error('Override reason required (min 10 characters)'), { status: 400 });
    }
    
    // Check faculty permission
    if (!['SUPER_ADMIN', 'COORDINATOR'].includes(user.role)) {
      const course = await stmt('SELECT * FROM courses WHERE id = ?').get(grade.course_id);
      if (course.faculty_id && course.faculty_id !== user.sub) {
        throw Object.assign(new Error('You are not assigned to this course'), { status: 403 });
      }
    }
    
    await stmt(`UPDATE gradebook_records SET 
          faculty_override_marks = ?, 
          final_marks = ?, 
          re_eval_requested = 0,
          faculty_override_reason = ?,
          overridden_by = ?,
          overridden_at = ?,
          updated_at = ?
          WHERE id = ?`).run(
      newMarksNum, newMarksNum, faculty_override_reason,
      user.sub, now(), now(), gradeId
    );
    
    return {
      message: 'Grade overridden successfully',
      original_marks: grade.auto_total_marks,
      new_marks: newMarksNum
    };
  },
  
  // GET /api/lms/faculty/proctor-queue (Faculty dashboard)
  async getProctorQueue(user) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    
    const terminated = await stmt(`
      SELECT sa.*, a.title as assessment_title, u.name as student_name,
             COALESCE(NULLIF(sa.reg_no, ''), u.usn) as usn,
             c.code as course_code
      FROM student_attempts sa
      JOIN assessments a ON a.id = sa.assessment_id
      JOIN courses c ON c.id = a.course_id
      JOIN users u ON u.id = sa.student_id
      WHERE sa.status = 'TERMINATED_VIOLATION'
        AND sa.appeal_status IN ('NONE', 'PENDING')
      ORDER BY sa.updated_at DESC
    `).all();
    
    const disputes = await stmt(`
      SELECT gr.*, sa.assessment_id, a.title as assessment_title, 
             u.name as student_name, u.usn, c.code as course_code
      FROM gradebook_records gr
      JOIN student_attempts sa ON sa.id = gr.attempt_id
      JOIN assessments a ON a.id = sa.assessment_id
      JOIN courses c ON c.id = a.course_id
      JOIN users u ON u.id = gr.student_id
      WHERE gr.re_eval_requested = 1
      ORDER BY gr.updated_at DESC
    `).all();
    
    const remoteRequests = await stmt(`
      SELECT rr.*, a.title as assessment_title, c.code as course_code
      FROM remote_assessment_requests rr
      JOIN assessments a ON a.id = rr.assessment_id
      JOIN courses c ON c.id = a.course_id
      WHERE rr.status = 'PENDING'
      ORDER BY rr.created_at DESC
    `).all();
    
    return { terminated_attempts: terminated, grade_disputes: disputes, remote_requests: remoteRequests };
  },

  // POST /api/lms/assessments/:assessment_id/remote-request
  async requestRemoteAssessment(user, assessmentId, params = {}) {
    if (user.role !== 'STUDENT') {
      throw Object.assign(new Error('Only students can request remote assessment access'), { status: 403 });
    }
    const assessment = await stmt('SELECT * FROM assessments WHERE id = ? AND is_published = 1').get(assessmentId);
    if (!assessment) {
      throw Object.assign(new Error('Assessment not found or not published'), { status: 404 });
    }
    const usn = String(params.usn || user.usn || user.sub).trim();
    const reason = String(params.reason || 'Remote home/hostel workstation check-in').trim();
    const locationNote = String(params.location_note || 'Off-campus verified browser').trim();
    const ts = now();
    const existing = await stmt(
      `SELECT * FROM remote_assessment_requests WHERE assessment_id = ? AND student_id = ?`
    ).get(assessmentId, user.sub);

    if (existing) {
      if (existing.status === 'APPROVED') {
        return existing;
      }
      await stmt(
        `UPDATE remote_assessment_requests SET student_name = ?, usn = ?, reason = ?, location_note = ?, status = 'PENDING', reviewer_note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = ? WHERE id = ?`
      ).run(user.name, usn, reason, locationNote, ts, existing.id);
      return await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(existing.id);
    }

    const id = randomUUID();
    await stmt(
      `INSERT INTO remote_assessment_requests(id,assessment_id,student_id,student_name,usn,reason,location_note,status,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`
    ).run(id, assessmentId, user.sub, user.name, usn, reason, locationNote, 'PENDING', ts, ts);
    return await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(id);
  },

  // GET /api/lms/assessments/:assessment_id/remote-request
  async getStudentRemoteRequest(user, assessmentId) {
    const row = await stmt(
      `SELECT * FROM remote_assessment_requests WHERE assessment_id = ? AND student_id = ?`
    ).get(assessmentId, user.sub);
    return row ? { status: row.status, request: row } : { status: 'NONE', request: null };
  },

  // POST /api/lms/remote-requests/:request_id/approve
  async approveRemoteRequest(user, requestId, params = {}) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    const row = await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(requestId);
    if (!row) {
      throw Object.assign(new Error('Remote assessment request not found'), { status: 404 });
    }
    const ts = now();
    const note = String(params.reviewer_note || 'Approved for AI-proctored remote exam session').trim();
    await stmt(
      `UPDATE remote_assessment_requests SET status = 'APPROVED', reviewed_by = ?, reviewer_note = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
    ).run(user.sub, note, ts, ts, requestId);
    return await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(requestId);
  },

  // POST /api/lms/remote-requests/:request_id/reject
  async rejectRemoteRequest(user, requestId, params = {}) {
    const allowedRoles = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
    if (!allowedRoles.includes(user.role)) {
      throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
    }
    const row = await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(requestId);
    if (!row) {
      throw Object.assign(new Error('Remote assessment request not found'), { status: 404 });
    }
    const ts = now();
    const note = String(params.reviewer_note || 'Remote request declined by faculty proctor — report to physical lab').trim();
    await stmt(
      `UPDATE remote_assessment_requests SET status = 'REJECTED', reviewed_by = ?, reviewer_note = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
    ).run(user.sub, note, ts, ts, requestId);
    return await stmt('SELECT * FROM remote_assessment_requests WHERE id = ?').get(requestId);
  },

  // POST /api/lms/attempts/:attempt_id/proctor-event
  async logProctorEvent(user, attemptId, params = {}) {
    const attempt = await stmt('SELECT * FROM student_attempts WHERE id = ? AND student_id = ?').get(attemptId, user.sub);
    if (!attempt) {
      throw Object.assign(new Error('Attempt not found'), { status: 404 });
    }
    const logId = randomUUID();
    await stmt('INSERT INTO proctor_audit_logs VALUES(?,?,?,?,?,?)').run(
      logId,
      attemptId,
      String(params.event_type || 'AI_PROCTOR_WARNING').slice(0, 64),
      user.sub,
      String(params.notes || '').slice(0, 500),
      now()
    );
    return { ok: true, id: logId };
  }
};
