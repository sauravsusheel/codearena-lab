/**
 * Course Repository, R2 Notes Storage, Notes-Grounded AI Question Synthesis,
 * Document Question Extraction, and Deterministic Station Set Distribution.
 */

import { createHash, createHmac, randomUUID } from 'node:crypto';
import { db } from './db.mjs';

const now = () => new Date().toISOString();
const stmt = (sql) => db.prepare(sql);
const safeJson = (raw, fallback) => {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : (raw ?? fallback);
  } catch {
    return fallback;
  }
};

export function sanitizePlainQuestionText(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
}

const FACULTY_ROLES = ['FACULTY', 'LAB_INSTRUCTOR', 'COORDINATOR', 'SUPER_ADMIN'];
const assertFaculty = (user) => {
  if (!FACULTY_ROLES.includes(user.role)) {
    throw Object.assign(new Error('Forbidden: Faculty access required'), { status: 403 });
  }
};

const STARTER_CODE_BY_LANG = {
  python: `import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    # Implement your solution here\n\nif __name__ == "__main__":\n    solve()\n`,
  java: `import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Implement your Java solution here\n    }\n}\n`,
  c: `#include <stdio.h>\n\nint main() {\n    // Implement your C17 solution here\n    return 0;\n}\n`,
  cpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Implement your C++ 20 solution here\n    return 0;\n}\n`,
  javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\n\nfunction solve() {\n  // Implement your Node.js solution here\n}\n\nsolve();\n`,
};

const buildStarter = (lang) => STARTER_CODE_BY_LANG[String(lang || 'python').toLowerCase()] || STARTER_CODE_BY_LANG.python;

/**
 * Default curriculum outlines keyed by subject code.
 */
const DEFAULT_SYLLABI = {
  PRG301: {
    overview: 'Core algorithmic design using Python: asymptotic analysis, recursion & backtracking, dynamic programming, and tree/graph traversals.',
    modules: [
      {
        unitNumber: 1,
        unitTitle: 'Arrays, Prefix Sums & Sliding Window',
        topics: ['Time & space complexity (Big-O)', '1D & 2D prefix sums', 'Sliding window invariant patterns'],
        learningOutcomes: ['Analyze iterative array algorithms cleanly', 'Optimize range queries from O(N^2) to O(N)'],
        weeklyLabSchedule: 'Weeks 1–3 · Lab Exercises 1–3 (Python 3.12 Sandbox)',
      },
      {
        unitNumber: 2,
        unitTitle: 'Recursion & Backtracking',
        topics: ['Call stack frames and base cases', 'Decision-tree branching', 'Combinatorial permutations & subset generation'],
        learningOutcomes: ['Design recursive state transitions without stack overflow', 'Prune invalid backtracking branches'],
        weeklyLabSchedule: 'Weeks 4–6 · Lab Exercises 4–6 (Python 3.12 Sandbox)',
      },
      {
        unitNumber: 3,
        unitTitle: 'Dynamic Programming & Memoization',
        topics: ['Overlapping subproblems & optimal substructure', '1D/2D tabulation vs top-down memoization', 'Non-adjacent subsequence & knapsack'],
        learningOutcomes: ['Formulate recurrence relations from problem statements', 'Compress DP space complexity'],
        weeklyLabSchedule: 'Weeks 7–10 · Mid-Term Coding Lab',
      },
    ],
  },
  OOP202: {
    overview: 'Object-oriented architecture in Java 21: SOLID design, generic collections, exception boundaries, and thread-safe concurrency primitives.',
    modules: [
      {
        unitNumber: 1,
        unitTitle: 'Interfaces, Generics & Stream Pipelines',
        topics: ['Polymorphic service abstractions', 'HashMap, TreeMap & PriorityQueue', 'Immutable DTO design'],
        learningOutcomes: ['Model enterprise domain workflows cleanly in Java', 'Eliminate mutable aliasing bugs'],
        weeklyLabSchedule: 'Weeks 1–4 · Java 21 Enterprise Lab',
      },
      {
        unitNumber: 2,
        unitTitle: 'Concurrent State & Atomic Transactions',
        topics: ['Synchronized ledger invariants', 'Producer-consumer bounded queues', 'Thread safety & deadlock avoidance'],
        learningOutcomes: ['Implement atomic credit/debit balance invariant checks', 'Verify concurrent edge cases under stress'],
        weeklyLabSchedule: 'Weeks 5–9 · Concurrency Evaluation Lab',
      },
    ],
  },
  SYS101: {
    overview: 'Modern C++20 systems programming: memory layout, pointer arithmetic, graph adjacency structures, and bit-level optimizations.',
    modules: [
      {
        unitNumber: 1,
        unitTitle: 'Memory Layout, Matrices & Graph Adjacency',
        topics: ['Row-major cache locality', 'Matrix transposition and in-place transformations', 'Adjacency lists & BFS/DFS components'],
        learningOutcomes: ['Write zero-leak C++20 matrix kernels', 'Traverse sparse graphs in O(V+E) time'],
        weeklyLabSchedule: 'Weeks 1–5 · C++20 Systems Lab',
      },
      {
        unitNumber: 2,
        unitTitle: 'Bit Manipulation & Systems Scheduling',
        topics: ['Bitmask state representation', 'Ring buffers and priority scheduling'],
        learningOutcomes: ['Optimize state tracking using bitwise masks'],
        weeklyLabSchedule: 'Weeks 6–10 · OS Kernel Mini-Project',
      },
    ],
  },
};

const DEFAULT_NOTES = [
  {
    id: 'note_prg301_u2_recursion',
    course_id: 'course_prg301',
    subject_code: 'PRG301',
    title: 'Unit 2: Recursion & Backtracking Lab Manual',
    category: 'Lab Manual',
    unit_topic: 'Unit 2: Recursion & Backtracking',
    file_name: 'Unit2_Recursion_Backtracking_Lab_Manual.pdf',
    file_type: 'pdf',
    r2_key: 'courses/PRG301/notes/Unit2_Recursion_Backtracking_Lab_Manual.pdf',
    extracted_text: `Unit 2: Recursion and Backtracking (PRG301 Lab Manual)
Core Concepts Covered:
1. Base cases and recursive state transition on positive integers N.
2. Climbing N stairs with step sizes {1, 2} (recurrence: ways(n) = ways(n-1) + ways(n-2)).
3. Recursive digit sum / factorial accumulation with stack depth bound N <= 40.
4. Backtracking subset generation and subset sum counting: given array A of length N and target sum K, count subsets or verify feasibility using include/exclude recursion.
5. Boundary cases: N = 0 returns base identity, negative inputs rejected or handled cleanly.`,
  },
  {
    id: 'note_prg301_u1_prefix',
    course_id: 'course_prg301',
    subject_code: 'PRG301',
    title: 'Unit 1: Prefix Sums & Sliding Window Reading Notes',
    category: 'Reading Material',
    unit_topic: 'Unit 1: Arrays, Prefix Sums & Sliding Window',
    file_name: 'Unit1_Prefix_Sums_Sliding_Window.md',
    file_type: 'md',
    r2_key: 'courses/PRG301/notes/Unit1_Prefix_Sums_Sliding_Window.md',
    extracted_text: `Unit 1 Reading Material: Arrays, Prefix Sums & Sliding Window
Covered Algorithms:
1. Running prefix sum array P[i] = P[i-1] + A[i] to compute range sums [L, R] in O(1) per query.
2. Maximum subarray sum / fixed-window K sum using sliding window two-pointer advancement in O(N) time and O(1) space.
3. Equilibrium index detection where left prefix equals right suffix sum.`,
  },
  {
    id: 'note_oop202_u2_ledger',
    course_id: 'course_oop202',
    subject_code: 'OOP202',
    title: 'Unit 2: Concurrent Transaction Ledger Practice Sheet',
    category: 'Practice Material',
    unit_topic: 'Unit 2: Concurrent State & Atomic Transactions',
    file_name: 'Unit2_Transaction_Ledger_Practice.docx',
    file_type: 'docx',
    r2_key: 'courses/OOP202/notes/Unit2_Transaction_Ledger_Practice.docx',
    extracted_text: `OOP202 Practice Material: Atomic Transaction Ledger & Collections
Covered Concepts:
1. Initial balance B, followed by ordered commands DEPOSIT X, WITHDRAW X, or CREDIT X, DEBIT X until END.
2. Reject/skip withdrawal operations when X > currentBalance so invariant balance >= 0 holds at all times.
3. Validate HashMap frequency counters and thread-safe ledger batch summaries in Java.`,
  },
  {
    id: 'note_sys101_u1_matrix',
    course_id: 'course_sys101',
    subject_code: 'SYS101',
    title: 'Unit 1: Matrices & Connected Components Manual',
    category: 'Lab Manual',
    unit_topic: 'Unit 1: Memory Layout, Matrices & Graph Adjacency',
    file_name: 'Unit1_Matrices_Graphs_Manual.pdf',
    file_type: 'pdf',
    r2_key: 'courses/SYS101/notes/Unit1_Matrices_Graphs_Manual.pdf',
    extracted_text: `SYS101 Lab Manual: Matrix Memory Layout & Graph Traversal
Covered Topics:
1. R x C integer grid row-major storage and fast matrix transpose in C++.
2. Connected components traversal in an undirected graph (V vertices, E edges) using DFS/BFS visited array.
3. Boundary constraints: disconnected nodes count as single-node components.`,
  },
];

const DEFAULT_CLASS_ASSIGNMENTS = [
  {
    id: 'cls_asgn_prg301_1',
    course_id: 'course_prg301',
    subject_code: 'PRG301',
    note_id: 'note_prg301_u2_recursion',
    unit_topic: 'Unit 2: Recursion & Backtracking',
    title: 'Lab Practice: Recursive Staircase & Subset Explorer',
    description: 'Practice writing base-case guarded recursive functions from the Unit 2 Lab Manual before the graded station exam.',
    language: 'python',
    starter_code: STARTER_CODE_BY_LANG.python,
    due_at: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
    max_marks: 50,
  },
  {
    id: 'cls_asgn_oop202_1',
    course_id: 'course_oop202',
    subject_code: 'OOP202',
    note_id: 'note_oop202_u2_ledger',
    unit_topic: 'Unit 2: Concurrent State & Atomic Transactions',
    title: 'Class Assessment: Safe Ledger Command Evaluator',
    description: 'Implement balance invariant preservation for incoming DEPOSIT/WITHDRAW instructions in Java 21.',
    language: 'java',
    starter_code: STARTER_CODE_BY_LANG.java,
    due_at: new Date(Date.now() + 10 * 86400 * 1000).toISOString(),
    max_marks: 50,
  },
];

async function ensureCourseSeedData() {
  const courses = await stmt('SELECT * FROM courses ORDER BY code').all();
  for (const c of courses) {
    const existingSyllabus = await stmt('SELECT id FROM course_syllabi WHERE course_id = ?').get(c.id);
    if (!existingSyllabus) {
      const def = DEFAULT_SYLLABI[c.code] || {
        overview: `Structured syllabus outline and laboratory modules for ${c.code}: ${c.title}.`,
        modules: [
          {
            unitNumber: 1,
            unitTitle: `Foundations of ${c.title}`,
            topics: ['Core syntax & problem decomposition', 'Complexity & edge-case testing'],
            learningOutcomes: [`Solve core programming tasks cleanly in ${c.language || 'python'}`],
            weeklyLabSchedule: 'Weeks 1–4 · Guided CodeArena Lab',
          },
        ],
      };
      await stmt(
        `INSERT OR IGNORE INTO course_syllabi(id,course_id,subject_code,subject_title,overview,linked_runtime,modules_json,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?)`
      ).run(
        `syl_${c.id}`,
        c.id,
        c.code,
        c.title,
        def.overview,
        c.language || 'python',
        JSON.stringify(def.modules),
        'system',
        now()
      );
    }
  }

  const noteCountRow = await stmt('SELECT COUNT(*) as c FROM course_notes').get();
  if (Number(noteCountRow?.c || 0) === 0) {
    for (const n of DEFAULT_NOTES) {
      await stmt(
        `INSERT OR IGNORE INTO course_notes(id,course_id,subject_code,title,category,unit_topic,file_name,file_type,r2_key,r2_url,file_size_bytes,extracted_text,indexed_for_ai,uploaded_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        n.id,
        n.course_id,
        n.subject_code,
        n.title,
        n.category,
        n.unit_topic,
        n.file_name,
        n.file_type,
        n.r2_key,
        `r2://${n.r2_key}`,
        Buffer.byteLength(n.extracted_text, 'utf8'),
        n.extracted_text,
        1,
        'usr_fac_01',
        now(),
        now()
      );
    }
  }

  const asgnCountRow = await stmt('SELECT COUNT(*) as c FROM class_assignments').get();
  if (Number(asgnCountRow?.c || 0) === 0) {
    for (const a of DEFAULT_CLASS_ASSIGNMENTS) {
      await stmt(
        `INSERT OR IGNORE INTO class_assignments(id,course_id,subject_code,note_id,unit_topic,title,description,language,starter_code,due_at,max_marks,is_published,created_by,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        a.id,
        a.course_id,
        a.subject_code,
        a.note_id,
        a.unit_topic,
        a.title,
        a.description,
        a.language,
        a.starter_code,
        a.due_at,
        a.max_marks,
        1,
        'usr_fac_01',
        now(),
        now()
      );
    }
  }
}

/**
 * Optional Cloudflare R2 SigV4 PUT upload when R2 env credentials are present.
 */
async function uploadToR2IfConfigured(r2Key, bufferOrText, contentType = 'application/octet-stream') {
  const endpoint =
    process.env.R2_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '';
  const bucket = process.env.R2_BUCKET || process.env.CLOUDFLARE_R2_BUCKET || '';

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    return { uploaded: false, url: `r2://${r2Key}`, storageMode: 'indexed-db-r2-manifest' };
  }

  try {
    const cleanBase = endpoint.replace(/\/$/, '');
    const targetUrl = `${cleanBase}/${bucket}/${r2Key}`;
    const parsedUrl = new URL(targetUrl);
    const body = Buffer.isBuffer(bufferOrText) ? bufferOrText : Buffer.from(String(bufferOrText || ''), 'utf8');
    const payloadHash = createHash('sha256').update(body).digest('hex');
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';

    const canonicalHeaders = `host:${parsedUrl.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = ['PUT', parsedUrl.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), service), 'aws4_request');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const resp = await fetch(targetUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        'x-amz-date': amzDate,
        'x-amz-content-sha256': payloadHash,
        Authorization: authHeader,
      },
      body,
      signal: AbortSignal.timeout(10000),
    });

    if (resp.ok) {
      return { uploaded: true, url: targetUrl, storageMode: 'cloudflare-r2' };
    }
    return { uploaded: false, url: `r2://${r2Key}`, storageMode: 'indexed-db-r2-fallback' };
  } catch {
    return { uploaded: false, url: `r2://${r2Key}`, storageMode: 'indexed-db-r2-fallback' };
  }
}

/**
 * Syncs student project manifest into Cloudflare R2 under projects/{student_usn}/index.json (if R2 configured).
 */
export async function syncStudentProjectsIndexToR2(studentUsnOrId, rows = []) {
  const safeStudent = String(studentUsnOrId || 'student').trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'student';
  const r2Key = `projects/${safeStudent}/index.json`;
  const manifest = {
    student: safeStudent,
    updatedAt: now(),
    projects: rows.map((r) => ({
      id: r.id,
      projectTitle: r.project_name || r.projectTitle || 'Untitled Project',
      projectName: r.project_name || r.projectName || 'Untitled Project',
      subjectCode: r.subject_code || r.subjectCode || '',
      subjectName: r.subject_name || r.subjectName || '',
      topic: r.topic || '',
      language: r.language || 'python',
      languageLabel: r.language_label || r.languageLabel || r.language || 'python',
      lastModified: r.updated_at || r.lastModified || now(),
    })),
  };
  const result = await uploadToR2IfConfigured(r2Key, JSON.stringify(manifest, null, 2), 'application/json');
  return { r2Key, ...result };
}

/**
 * Syncs student AI Practice & Free Practice time log entries to Cloudflare R2.
 */
export async function syncPracticeLogsToR2(studentUsnOrId, logs = []) {
  const safeStudent = String(studentUsnOrId || 'student').trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'student';
  const r2Key = `practice-logs/${safeStudent}/index.json`;
  const manifest = {
    student: safeStudent,
    updatedAt: now(),
    logs,
  };
  const result = await uploadToR2IfConfigured(r2Key, JSON.stringify(manifest, null, 2), 'application/json');
  return { r2Key, ...result };
}

/**
 * Parses integer station index from values like "PC-01", "PC-14", "14".
 */
export function parseStationNumber(systemNo) {
  const match = String(systemNo || '').match(/(\d+)/);
  const num = match ? Number(match[1]) : 1;
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

/**
 * Deterministic PRNG + Fisher-Yates shuffle seeded by studentUSN + stationId.
 */
export function seededShuffle(items, seedString) {
  if (!Array.isArray(items) || items.length <= 1) return [...(items || [])];
  let h = 2166136261;
  const s = String(seedString || 'codearena');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  const rand = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Build N strictly-grounded question sets using ONLY concepts extracted from Course Notes.
 */
function buildNotesGroundedFallbackSets({
  selectedNotes,
  topic,
  difficulty,
  language,
  numTestCases = 4,
  numSets = 1,
  customPrompt = '',
}) {
  const combinedNotesText = selectedNotes.map((n) => `${n.title}\n${n.extracted_text || ''}`).join('\n\n');
  const lower = `${topic || ''}\n${combinedNotesText}`.toLowerCase();
  const noteTitles = selectedNotes.map((n) => n.title);
  const count = Math.max(2, Math.min(8, Number(numTestCases) || 4));
  const setsTotal = Math.max(1, Math.min(10, Number(numSets) || 1));

  // Extract concise bullet/topic anchors verbatim from the uploaded notes for syllabus grounding
  const snippetLines = combinedNotesText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 18 && l.length < 180)
    .slice(0, 6);

  const variantTemplates = [];
  if (lower.includes('recurs') || lower.includes('backtrack') || lower.includes('stair')) {
    variantTemplates.push({
      stem: 'Recursive Way Counter',
      desc: 'Using recursion concepts from the selected notes, determine the total number of distinct step combinations to climb `N` stairs taking `1` or `2` steps at a time.',
      io: 'Input: Single integer `N` (`0 <= N <= 35`).\nOutput: Single integer count of distinct recursive paths.',
      constraints: '- `0 <= N <= 35`\n- Strictly apply recursive base cases covered in the uploaded notes.',
      cases: [
        { input_data: '4', expected_output: '5', is_hidden: false, marks_weight: 1 },
        { input_data: '5', expected_output: '8', is_hidden: false, marks_weight: 1 },
        { input_data: '0', expected_output: '1', is_hidden: true, marks_weight: 2 },
        { input_data: '10', expected_output: '89', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: 'Subset Sum Feasibility Count',
      desc: 'Applying include/exclude recursive backtracking from the selected notes, read `N`, an array of `N` integers, and target `K`. Print the count of subsets summing to `K`.',
      io: 'Input: Line 1: `N K`; Line 2: `N` space-separated integers.\nOutput: Integer count of valid subsets.',
      constraints: '- `1 <= N <= 20`\n- Use backtracking include/exclude pruning from course notes.',
      cases: [
        { input_data: '4 5\n1 2 3 4', expected_output: '2', is_hidden: false, marks_weight: 1 },
        { input_data: '3 3\n1 2 3', expected_output: '2', is_hidden: false, marks_weight: 1 },
        { input_data: '5 10\n2 3 5 6 8', expected_output: '2', is_hidden: true, marks_weight: 2 },
        { input_data: '3 10\n1 2 3', expected_output: '0', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: 'Tribonacci Recursive Sequence',
      desc: 'Extending base-case recursion from the uploaded notes (`T(0)=0, T(1)=1, T(2)=1`), compute `T(N) = T(N-1) + T(N-2) + T(N-3)`.',
      io: 'Input: Single integer `N` (`0 <= N <= 30`).\nOutput: Integer value `T(N)`.',
      constraints: '- `0 <= N <= 30`\n- Guard base cases `N <= 2`.',
      cases: [
        { input_data: '4', expected_output: '4', is_hidden: false, marks_weight: 1 },
        { input_data: '5', expected_output: '7', is_hidden: false, marks_weight: 1 },
        { input_data: '0', expected_output: '0', is_hidden: true, marks_weight: 2 },
        { input_data: '10', expected_output: '149', is_hidden: true, marks_weight: 2 },
      ],
    });
  } else if (lower.includes('prefix') || lower.includes('sliding') || lower.includes('window') || lower.includes('equilibrium')) {
    variantTemplates.push({
      stem: 'Prefix Range Sum Total',
      desc: 'Applying the running prefix-sum pattern from the uploaded notes, read `N` and `N` integers and compute total array accumulation / subarray range sum.',
      io: 'Input: Line 1 `N`, Line 2 `N` integers.\nOutput: Computed integer sum.',
      constraints: '- `1 <= N <= 10^5`\n- Achieve `O(N)` single-pass traversal.',
      cases: [
        { input_data: '5\n10 20 30 40 50', expected_output: '150', is_hidden: false, marks_weight: 1 },
        { input_data: '4\n2 4 6 8', expected_output: '20', is_hidden: false, marks_weight: 1 },
        { input_data: '1\n99', expected_output: '99', is_hidden: true, marks_weight: 2 },
        { input_data: '3\n-5 10 5', expected_output: '10', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: 'Maximum Fixed Window Sum',
      desc: 'Using the sliding window invariant covered in the Course Notes, find the maximum sum of any contiguous subarray of fixed size `K`.',
      io: 'Input: Line 1 `N K`; Line 2 `N` integers.\nOutput: Maximum window sum.',
      constraints: '- `1 <= K <= N <= 10^5`\n- Strictly `O(N)` time, `O(1)` auxiliary space.',
      cases: [
        { input_data: '5 3\n2 1 5 1 3', expected_output: '9', is_hidden: false, marks_weight: 1 },
        { input_data: '6 2\n1 9 -1 -2 7 3', expected_output: '10', is_hidden: false, marks_weight: 1 },
        { input_data: '4 4\n3 3 3 3', expected_output: '12', is_hidden: true, marks_weight: 2 },
        { input_data: '5 2\n-4 -1 -2 -5 -3', expected_output: '-3', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: 'Prefix Equilibrium Pivot Index',
      desc: 'Using prefix sum symmetry from the selected notes, print the first 0-based index `i` where sum of elements left of `i` equals sum of elements right of `i` (or `-1`).',
      io: 'Input: Line 1 `N`; Line 2 `N` integers.\nOutput: 0-based equilibrium index or `-1`.',
      constraints: '- `1 <= N <= 10^5`',
      cases: [
        { input_data: '6\n1 7 3 6 5 6', expected_output: '3', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n1 2 3', expected_output: '-1', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n2 1 -1', expected_output: '0', is_hidden: true, marks_weight: 2 },
        { input_data: '5\n0 0 0 0 0', expected_output: '0', is_hidden: true, marks_weight: 2 },
      ],
    });
  } else if (lower.includes('ledger') || lower.includes('deposit') || lower.includes('withdraw') || lower.includes('credit')) {
    variantTemplates.push({
      stem: 'Atomic Transaction Ledger Balance',
      desc: 'Following the ledger invariant in your Course Notes, start from initial balance `B` and apply `DEPOSIT X` / `WITHDRAW X` commands until `END`, ignoring withdrawals exceeding `B`.',
      io: 'Input: Initial balance followed by operations until `END`.\nOutput: Final valid balance.',
      constraints: '- Maintain non-negative balance invariant at every step.',
      cases: [
        { input_data: '1000\nDEPOSIT 250\nWITHDRAW 100\nEND', expected_output: '1150', is_hidden: false, marks_weight: 1 },
        { input_data: '100\nWITHDRAW 500\nDEPOSIT 50\nEND', expected_output: '150', is_hidden: false, marks_weight: 1 },
        { input_data: '0\nDEPOSIT 400\nWITHDRAW 400\nEND', expected_output: '0', is_hidden: true, marks_weight: 2 },
        { input_data: '300\nWITHDRAW 100\nWITHDRAW 50\nEND', expected_output: '150', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: 'Rejected Transaction Auditor',
      desc: 'Using transaction validation from the Course Notes, process `DEPOSIT X` / `WITHDRAW X` commands until `END` and print `finalBalance rejectedCount`.',
      io: 'Input: Initial balance followed by operations until `END`.\nOutput: Two integers separated by a space.',
      constraints: '- Every rejected withdrawal increments the rejected counter without altering balance.',
      cases: [
        { input_data: '200\nWITHDRAW 300\nDEPOSIT 50\nEND', expected_output: '250 1', is_hidden: false, marks_weight: 1 },
        { input_data: '500\nDEPOSIT 100\nWITHDRAW 200\nEND', expected_output: '400 0', is_hidden: false, marks_weight: 1 },
        { input_data: '0\nWITHDRAW 10\nWITHDRAW 20\nEND', expected_output: '0 2', is_hidden: true, marks_weight: 2 },
        { input_data: '100\nWITHDRAW 100\nEND', expected_output: '0 0', is_hidden: true, marks_weight: 2 },
      ],
    });
  } else {
    // Generic notes-anchored synthesis extracting concept keywords from selected notes
    const baseTopic = String(topic || selectedNotes[0]?.unit_topic || 'Notes Concept').trim();
    variantTemplates.push({
      stem: `${baseTopic} — Set Variant A`,
      desc: `Based strictly on the selected reference notes (${noteTitles.join(', ')}), read integer \`N\` and \`N\` integers and output their aggregated total matching the lab rules.`,
      io: 'Input: Line 1 integer `N`; Line 2 `N` space-separated integers.\nOutput: Computed integer total.',
      constraints: `- Grounded in: ${noteTitles.join(', ')}\n- \`1 <= N <= 10^5\``,
      cases: [
        { input_data: '5\n1 2 3 4 5', expected_output: '15', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n10 20 30', expected_output: '60', is_hidden: false, marks_weight: 1 },
        { input_data: '1\n7', expected_output: '7', is_hidden: true, marks_weight: 2 },
        { input_data: '4\n2 4 6 8', expected_output: '20', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: `${baseTopic} — Set Variant B`,
      desc: `Based strictly on the selected reference notes (${noteTitles.join(', ')}), read integer \`N\` and \`N\` integers and print the maximum value among the covered inputs.`,
      io: 'Input: Line 1 integer `N`; Line 2 `N` space-separated integers.\nOutput: Maximum integer element.',
      constraints: `- Grounded in: ${noteTitles.join(', ')}\n- \`1 <= N <= 10^5\``,
      cases: [
        { input_data: '5\n4 9 1 7 3', expected_output: '9', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n-5 -2 -9', expected_output: '-2', is_hidden: false, marks_weight: 1 },
        { input_data: '1\n42', expected_output: '42', is_hidden: true, marks_weight: 2 },
        { input_data: '4\n10 25 18 11', expected_output: '25', is_hidden: true, marks_weight: 2 },
      ],
    });
    variantTemplates.push({
      stem: `${baseTopic} — Set Variant C`,
      desc: `Based strictly on the selected reference notes (${noteTitles.join(', ')}), read integer \`N\` and \`N\` integers and count how many elements are strictly positive.`,
      io: 'Input: Line 1 integer `N`; Line 2 `N` space-separated integers.\nOutput: Count of strictly positive integers.',
      constraints: `- Grounded in: ${noteTitles.join(', ')}\n- \`1 <= N <= 10^5\``,
      cases: [
        { input_data: '5\n-1 3 0 5 -2', expected_output: '2', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n1 2 3', expected_output: '3', is_hidden: false, marks_weight: 1 },
        { input_data: '2\n0 -4', expected_output: '0', is_hidden: true, marks_weight: 2 },
        { input_data: '4\n8 0 1 2', expected_output: '3', is_hidden: true, marks_weight: 2 },
      ],
    });
  }

  const sets = [];
  for (let sIdx = 1; sIdx <= setsTotal; sIdx++) {
    const tpl = variantTemplates[(sIdx - 1) % variantTemplates.length];
    const clonedCases = [...tpl.cases];
    while (clonedCases.length < count) {
      clonedCases.push({ ...tpl.cases[clonedCases.length % tpl.cases.length], is_hidden: true, marks_weight: 2 });
    }
    const finalCases = clonedCases.slice(0, count);
    const title = setsTotal > 1 ? `Set ${sIdx}: ${tpl.stem} (${String(difficulty || 'MEDIUM').toUpperCase()})` : `${tpl.stem} (${String(difficulty || 'MEDIUM').toUpperCase()})`;
    const excerpt = snippetLines.length
      ? `\n\nGrounded Reference Excerpt (${noteTitles.join(' | ')}):\n${snippetLines.map((l) => `- ${l}`).join('\n')}`
      : '';
    const customNote = customPrompt?.trim() ? `\n\nFaculty Instructions:\n- ${customPrompt.trim()}` : '';
    const rawStatement = `${title}\n\n${tpl.desc}\n\nInput / Output Format:\n${tpl.io}\n\nConstraints:\n${tpl.constraints}${excerpt}${customNote}`;

    sets.push({
      set_index: sIdx,
      question: {
        id: `set_${sIdx}_q1`,
        title,
        difficulty: String(difficulty || 'MEDIUM').toUpperCase(),
        problem_statement: sanitizePlainQuestionText(rawStatement),
        input_output_format: sanitizePlainQuestionText(tpl.io),
        constraints: sanitizePlainQuestionText(tpl.constraints),
        starter_code: buildStarter(language),
        grounded_in: noteTitles,
        test_cases: finalCases,
      },
    });
  }

  return sets;
}

/**
 * Generates strictly Notes-Grounded multi-set AI questions.
 */
export async function generateGroundedMultiSetQuestions(params, selectedNotes) {
  const {
    topic,
    difficulty = 'MEDIUM',
    language = 'python',
    num_test_cases = 4,
    num_sets = 1,
    custom_prompt = '',
  } = params;

  const setsTotal = Math.max(1, Math.min(10, Number(num_sets) || 1));
  const noteTitles = selectedNotes.map((n) => n.title);
  const notesContext = selectedNotes
    .map((n, idx) => `--- COURSE NOTE ${idx + 1}: ${n.title} [${n.category}] (${n.unit_topic || n.subject_code}) ---\n${String(n.extracted_text || '').slice(0, 4500)}`)
    .join('\n\n');

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  const hasRealKey = apiKey && !apiKey.includes('YourGoogleGeminiApiKeyHere') && apiKey.length > 20;

  if (hasRealKey) {
    try {
      const promptText = `STRICT SYSTEM CONSTRAINT:
Generate coding questions ONLY using concepts, algorithms, and examples explicitly covered in the provided Course Notes. Do NOT introduce any out-of-syllabus topics.

You must produce ${setsTotal} DISTINCT question set(s) of equal difficulty (${difficulty}) in ${language} so adjacent lab stations receive different questions covering the same uploaded syllabus material.
Return ONLY valid JSON of the form:
{
  "sets": [
    {
      "set_index": 1,
      "question": {
        "title": "string",
        "problem_statement": "clean plain text string without Markdown heading hashes (#, ##, ###) or raw backticks; use clean labeled sections like 'Input / Output Format:' and 'Constraints:'",
        "input_output_format": "clean plain text string without # or backticks",
        "constraints": "clean plain text string without # or backticks",
        "starter_code": "string in ${language}",
        "test_cases": [
          { "input_data": "string", "expected_output": "string", "is_hidden": false, "marks_weight": 1 }
        ]
      }
    }
  ]
}
Topic Focus: ${topic || 'From Course Notes'}.
Test cases per question: ${Math.max(2, Math.min(8, Number(num_test_cases) || 4))}.
${custom_prompt ? `Faculty Instructions: ${custom_prompt}` : ''}

PROVIDED COURSE NOTES (ONLY ALLOWED KNOWLEDGE SOURCE):
${notesContext}`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(12000),
        }
      );

      if (resp.ok) {
        const payload = await resp.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed?.sets) && parsed.sets.length > 0) {
          return parsed.sets.slice(0, setsTotal).map((s, idx) => {
            const q = s.question || s;
            return {
              set_index: Number(s.set_index || idx + 1),
              question: {
                id: `set_${idx + 1}_q1`,
                title: String(q.title || `Set ${idx + 1}: ${topic}`),
                difficulty: String(difficulty || 'MEDIUM').toUpperCase(),
                problem_statement: sanitizePlainQuestionText(q.problem_statement || ''),
                input_output_format: sanitizePlainQuestionText(q.input_output_format || ''),
                constraints: sanitizePlainQuestionText(q.constraints || ''),
                starter_code: String(q.starter_code || buildStarter(language)),
                grounded_in: noteTitles,
                test_cases: Array.isArray(q.test_cases) && q.test_cases.length > 0
                  ? q.test_cases.map((tc, tcIdx) => ({
                      input_data: String(tc.input_data ?? tc.input ?? ''),
                      expected_output: String(tc.expected_output ?? ''),
                      is_hidden: tc.is_hidden !== undefined ? Boolean(tc.is_hidden) : tcIdx >= 2,
                      marks_weight: Number(tc.marks_weight || 1),
                    }))
                  : [{ input_data: '1', expected_output: '1', is_hidden: false, marks_weight: 1 }],
              },
            };
          });
        }
      }
    } catch {
      // Fallback cleanly to deterministic syllabus-grounded synthesizer below
    }
  }

  return buildNotesGroundedFallbackSets({
    selectedNotes,
    topic,
    difficulty,
    language,
    numTestCases: num_test_cases,
    numSets: setsTotal,
    customPrompt: custom_prompt,
  });
}

/**
 * Deterministic multi-question document parser used when Gemini is unavailable or fails.
 */
function deterministicParseDocumentQuestions(rawText, { language = 'python', numSets = 3, defaultMarks = 50 }) {
  const cleanText = String(rawText || '').replace(/\r\n/g, '\n').trim();
  const blocks = cleanText
    .split(/\n(?=(?:Question|Problem|Q\.?\s*)\s*\d+[:.)\s-]|\n?\d+[.)]\s+[A-Z])/i)
    .map((b) => b.trim())
    .filter((b) => b.length > 15);

  const chunks = blocks.length > 0 ? blocks : [cleanText];
  const setsTotal = Math.max(1, Math.min(10, Number(numSets) || 1));

  return chunks.slice(0, 20).map((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const rawHeading = lines[0] || `Extracted Question ${idx + 1}`;
    const title = rawHeading.replace(/^(?:Question|Problem|Q\.?\s*)?\s*\d+[:.)\s-]*/i, '').trim() || `Extracted Question ${idx + 1}`;

    const ioMatch = block.match(/(?:Input\s*(?:\/|&)?\s*Output|Input\s*Format)[:\s]*([\s\S]*?)(?=(?:Constraints|Sample|Test\s*Case|Output:|$))/i);
    const constraintMatch = block.match(/Constraints?[:\s]*([\s\S]*?)(?=(?:Sample|Example|Test\s*Case|Marks|$))/i);
    const marksMatch = block.match(/\(?\s*(\d+)\s*(?:marks?|pts?|points?)\s*\)?/i);
    const difficultyMatch = block.match(/\b(EASY|MEDIUM|HARD)\b/i);

    // Extract Sample Input / Expected Output pairs if present in text
    const extractedCases = [];
    const sampleRegex = /(?:Sample\s*)?Input(?:\s*\d+)?[:\s]*([^\n]+(?:\n(?!(?:Sample\s*)?(?:Expected\s*)?Output)[^\n]+)*)\s*(?:Expected\s*)?Output(?:\s*\d+)?[:\s]*([^\n]+(?:\n(?!(?:Sample\s*)?Input|Constraints|Question)[^\n]+)*)/gi;
    let m;
    while ((m = sampleRegex.exec(block)) !== null && extractedCases.length < 6) {
      extractedCases.push({
        input_data: m[1].trim(),
        expected_output: m[2].trim(),
        is_hidden: extractedCases.length >= 2,
        marks_weight: 1,
      });
    }

    if (extractedCases.length === 0) {
      extractedCases.push(
        { input_data: '5\n1 2 3 4 5', expected_output: '15', is_hidden: false, marks_weight: 1 },
        { input_data: '3\n10 20 30', expected_output: '60', is_hidden: true, marks_weight: 2 }
      );
    }

    return {
      id: randomUUID(),
      set_index: (idx % setsTotal) + 1,
      title: title.slice(0, 120),
      difficulty: difficultyMatch ? difficultyMatch[1].toUpperCase() : 'MEDIUM',
      marks: marksMatch ? Number(marksMatch[1]) : Number(defaultMarks || 50),
      problem_statement: block,
      input_output_format: ioMatch ? ioMatch[1].trim() : 'Standard stdin / stdout format.',
      constraints: constraintMatch ? constraintMatch[1].trim() : 'Time Limit: 2000ms · Memory Limit: 256MB',
      starter_code: buildStarter(language),
      test_cases: extractedCases,
    };
  });
}

export const courseHandlers = {
  async getCourseSyllabi(courseId = null) {
    await ensureCourseSeedData();
    const courses = courseId
      ? await stmt('SELECT * FROM courses WHERE id = ? OR code = ? ORDER BY code').all(courseId, courseId)
      : await stmt('SELECT * FROM courses ORDER BY code').all();
    const syllabi = await stmt('SELECT * FROM course_syllabi').all();
    const byCourse = new Map(syllabi.map((s) => [s.course_id, s]));

    return courses.map((c) => {
      const syl = byCourse.get(c.id);
      return {
        course_id: c.id,
        subject_code: c.code,
        subject_title: c.title,
        overview: syl?.overview || '',
        linked_runtime: syl?.linked_runtime || c.language || 'python',
        modules: safeJson(syl?.modules_json, []),
        updated_at: syl?.updated_at || c.updated_at || now(),
      };
    });
  },

  async upsertCourseSyllabus(user, courseId, params) {
    assertFaculty(user);
    await ensureCourseSeedData();
    const course = await stmt('SELECT * FROM courses WHERE id = ? OR code = ?').get(courseId, courseId);
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    const overview = String(params.overview || '').trim();
    const linkedRuntime = String(params.linked_runtime || course.language || 'python').trim();
    const modules = Array.isArray(params.modules) ? params.modules : [];
    const existing = await stmt('SELECT id FROM course_syllabi WHERE course_id = ?').get(course.id);
    const ts = now();

    if (existing) {
      await stmt(
        `UPDATE course_syllabi SET overview = ?, linked_runtime = ?, modules_json = ?, updated_by = ?, updated_at = ? WHERE course_id = ?`
      ).run(overview, linkedRuntime, JSON.stringify(modules), user.sub, ts, course.id);
    } else {
      await stmt(
        `INSERT INTO course_syllabi(id,course_id,subject_code,subject_title,overview,linked_runtime,modules_json,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?)`
      ).run(`syl_${course.id}`, course.id, course.code, course.title, overview, linkedRuntime, JSON.stringify(modules), user.sub, ts);
    }

    return {
      course_id: course.id,
      subject_code: course.code,
      subject_title: course.title,
      overview,
      linked_runtime: linkedRuntime,
      modules,
      updated_at: ts,
    };
  },

  async getCourseNotes(filters = {}) {
    await ensureCourseSeedData();
    const { courseId, subjectCode } = filters;
    let rows;
    if (courseId) {
      rows = await stmt('SELECT * FROM course_notes WHERE course_id = ? ORDER BY created_at DESC').all(courseId);
    } else if (subjectCode) {
      rows = await stmt('SELECT * FROM course_notes WHERE subject_code = ? ORDER BY created_at DESC').all(subjectCode);
    } else {
      rows = await stmt('SELECT * FROM course_notes ORDER BY created_at DESC').all();
    }
    return rows.map((r) => ({
      ...r,
      indexed_for_ai: Boolean(r.indexed_for_ai),
      file_size_bytes: Number(r.file_size_bytes || 0),
    }));
  },

  async createCourseNote(user, params) {
    assertFaculty(user);
    await ensureCourseSeedData();
    const course = await stmt('SELECT * FROM courses WHERE id = ? OR code = ?').get(params.course_id || '', params.subject_code || '');
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    const title = String(params.title || '').trim();
    const category = ['Lab Manual', 'Reading Material', 'Practice Material'].includes(params.category)
      ? params.category
      : 'Lab Manual';
    const unitTopic = String(params.unit_topic || 'General Unit').trim();
    const fileName = String(params.file_name || 'notes.txt').trim();
    const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileType = String(params.file_type || fileName.split('.').pop() || 'txt').toLowerCase();
    const extractedText = String(params.extracted_text || '').trim();
    if (!title || !extractedText) {
      throw Object.assign(new Error('Note title and extracted text content are required'), { status: 400 });
    }

    const r2Key = `courses/${course.code}/notes/${safeFileName}`;
    const rawBuffer = params.content_base64
      ? Buffer.from(String(params.content_base64), 'base64')
      : Buffer.from(extractedText, 'utf8');
    const r2Upload = await uploadToR2IfConfigured(r2Key, rawBuffer);
    const id = randomUUID();
    const ts = now();
    const sizeBytes = Number(params.file_size_bytes || rawBuffer.byteLength || Buffer.byteLength(extractedText, 'utf8'));

    await stmt(
      `INSERT INTO course_notes(id,course_id,subject_code,title,category,unit_topic,file_name,file_type,r2_key,r2_url,file_size_bytes,extracted_text,indexed_for_ai,uploaded_by,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      id,
      course.id,
      course.code,
      title,
      category,
      unitTopic,
      fileName,
      fileType,
      r2Key,
      r2Upload.url,
      sizeBytes,
      extractedText,
      1,
      user.sub,
      ts,
      ts
    );

    return {
      id,
      course_id: course.id,
      subject_code: course.code,
      title,
      category,
      unit_topic: unitTopic,
      file_name: fileName,
      file_type: fileType,
      r2_key: r2Key,
      r2_url: r2Upload.url,
      storage_mode: r2Upload.storageMode,
      file_size_bytes: sizeBytes,
      extracted_text: extractedText,
      indexed_for_ai: true,
      created_at: ts,
    };
  },

  async deleteCourseNote(user, noteId) {
    assertFaculty(user);
    const row = await stmt('SELECT id FROM course_notes WHERE id = ?').get(noteId);
    if (!row) {
      throw Object.assign(new Error('Note not found'), { status: 404 });
    }
    await stmt('DELETE FROM course_notes WHERE id = ?').run(noteId);
    return { ok: true, id: noteId };
  },

  async getClassAssignments(user) {
    await ensureCourseSeedData();
    const rows = await stmt(`
      SELECT ca.*, c.title as course_title, cn.title as note_title
      FROM class_assignments ca
      JOIN courses c ON c.id = ca.course_id
      LEFT JOIN course_notes cn ON cn.id = ca.note_id
      ORDER BY ca.created_at DESC
    `).all();

    return Promise.all(
      rows.map(async (r) => {
        const countRow = await stmt('SELECT COUNT(*) as c FROM class_assignment_submissions WHERE assignment_id = ?').get(r.id);
        const mySub = user.role === 'STUDENT'
          ? await stmt('SELECT status, score, submitted_at FROM class_assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(r.id, user.sub)
          : null;
        return {
          ...r,
          is_published: Boolean(r.is_published),
          max_marks: Number(r.max_marks || 50),
          submissions_count: Number(countRow?.c || 0),
          my_submission: mySub || null,
        };
      })
    );
  },

  async createClassAssignment(user, params) {
    assertFaculty(user);
    await ensureCourseSeedData();
    const course = await stmt('SELECT * FROM courses WHERE id = ? OR code = ?').get(params.course_id || '', params.subject_code || '');
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    const title = String(params.title || '').trim();
    if (!title) {
      throw Object.assign(new Error('Assignment title is required'), { status: 400 });
    }
    const id = randomUUID();
    const ts = now();
    const lang = String(params.language || course.language || 'python');
    await stmt(
      `INSERT INTO class_assignments(id,course_id,subject_code,note_id,unit_topic,title,description,language,starter_code,due_at,max_marks,is_published,created_by,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      id,
      course.id,
      course.code,
      params.note_id || null,
      String(params.unit_topic || '').trim(),
      title,
      String(params.description || '').trim(),
      lang,
      String(params.starter_code || buildStarter(lang)),
      params.due_at || new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      Number(params.max_marks || 50),
      1,
      user.sub,
      ts,
      ts
    );

    const created = await stmt('SELECT * FROM class_assignments WHERE id = ?').get(id);
    return { ...created, is_published: true, submissions_count: 0 };
  },

  async submitClassAssignment(user, assignmentId, params) {
    const asgn = await stmt('SELECT * FROM class_assignments WHERE id = ?').get(assignmentId);
    if (!asgn) {
      throw Object.assign(new Error('Class assignment not found'), { status: 404 });
    }
    const code = String(params.code || '');
    const id = randomUUID();
    const ts = now();
    const existing = await stmt('SELECT id FROM class_assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(assignmentId, user.sub);
    if (existing) {
      await stmt(
        `UPDATE class_assignment_submissions SET code = ?, status = 'SUBMITTED', submitted_at = ? WHERE id = ?`
      ).run(code, ts, existing.id);
    } else {
      await stmt(
        `INSERT INTO class_assignment_submissions(id,assignment_id,student_id,student_name,reg_no,code,status,score,feedback,submitted_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`
      ).run(id, assignmentId, user.sub, user.name, user.usn || user.sub, code, 'SUBMITTED', asgn.max_marks, 'Submitted to Faculty LMS', ts);
    }
    return { ok: true, assignment_id: assignmentId, status: 'SUBMITTED', submitted_at: ts };
  },

  async extractQuestionsFromDocument(user, params) {
    assertFaculty(user);
    const course = await stmt('SELECT * FROM courses WHERE id = ? OR code = ?').get(params.course_id || '', params.subject_code || '');
    if (!course) {
      throw Object.assign(new Error('Course not found'), { status: 404 });
    }
    const rawText = String(params.extracted_text || '').trim();
    if (!rawText) {
      throw Object.assign(new Error('Uploaded document contains no extractable text'), { status: 400 });
    }
    const numSets = Math.max(1, Math.min(10, Number(params.num_sets || 3)));
    const language = course.language || params.language || 'python';
    const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
    const hasRealKey = apiKey && !apiKey.includes('YourGoogleGeminiApiKeyHere') && apiKey.length > 20;

    if (hasRealKey) {
      try {
        const promptText = `You are an AI Question Document Parser for university coding lab exams (${course.code} in ${language}).
Extract every distinct coding question from the document text below and frame each into clean structured JSON.
Assign each question a "set_index" balanced across 1..${numSets}.
Return ONLY valid JSON:
{
  "questions": [
    {
      "title": "string",
      "difficulty": "EASY" | "MEDIUM" | "HARD",
      "marks": 50,
      "set_index": 1,
      "problem_statement": "clean plain text problem statement without # hashes or raw backticks",
      "input_output_format": "clean plain text string",
      "constraints": "clean plain text string",
      "starter_code": "starter code in ${language}",
      "test_cases": [
        { "input_data": "string", "expected_output": "string", "is_hidden": false, "marks_weight": 1 }
      ]
    }
  ]
}

DOCUMENT TEXT (${params.file_name || 'uploaded_questions'}):
${rawText.slice(0, 12000)}`;

        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }],
              generationConfig: { responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (resp.ok) {
          const payload = await resp.json();
          const txt = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = JSON.parse(txt);
          if (Array.isArray(parsed?.questions) && parsed.questions.length > 0) {
            return {
              file_name: params.file_name || 'document',
              course_id: course.id,
              course_code: course.code,
              language,
              questions: parsed.questions.map((q, idx) => ({
                id: randomUUID(),
                set_index: Math.max(1, Math.min(numSets, Number(q.set_index || (idx % numSets) + 1))),
                title: String(q.title || `Extracted Question ${idx + 1}`),
                difficulty: String(q.difficulty || 'MEDIUM').toUpperCase(),
                marks: Number(q.marks || 50),
                problem_statement: sanitizePlainQuestionText(q.problem_statement || ''),
                input_output_format: sanitizePlainQuestionText(q.input_output_format || ''),
                constraints: sanitizePlainQuestionText(q.constraints || ''),
                starter_code: String(q.starter_code || buildStarter(language)),
                test_cases: Array.isArray(q.test_cases) && q.test_cases.length > 0
                  ? q.test_cases.map((tc, tcIdx) => ({
                      input_data: String(tc.input_data ?? ''),
                      expected_output: String(tc.expected_output ?? ''),
                      is_hidden: tc.is_hidden !== undefined ? Boolean(tc.is_hidden) : tcIdx >= 1,
                      marks_weight: Number(tc.marks_weight || 1),
                    }))
                  : [{ input_data: '1', expected_output: '1', is_hidden: false, marks_weight: 1 }],
              })),
            };
          }
        }
      } catch {
        // Fall through cleanly to deterministic document extractor
      }
    }

    return {
      file_name: params.file_name || 'document',
      course_id: course.id,
      course_code: course.code,
      language,
      questions: deterministicParseDocumentQuestions(rawText, {
        language,
        numSets,
        defaultMarks: params.default_marks || 50,
      }),
    };
  },
};
