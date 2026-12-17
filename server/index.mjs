import http from 'node:http';
import { URL } from 'node:url';
import { randomUUID, createHmac, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { redisCommand, redisPush, redisPop, redisMultiPush, parseRedisUrls, getActiveWorkers, DEFAULT_PRIORITY_QUEUES } from './redisQueue.mjs';
import { db, DB_PATH, DATA_DIR } from './db.mjs';
import { analyze as analyzePlagiarism } from './plagiarism.mjs';
import { runDocker, startDockerInteractive, dockerAvailable, isGVisorAvailable } from './sandbox.mjs';
import { handleExecuteSubmit, handleExecutePoll, startFallbackInteractiveSession, executeCodeUnified } from './judge0Execution.mjs';
import { initTelemetryWebSocket, broadcastStationHeartbeat, broadcastTelemetryEvent, broadcastNotification, sendStationCommand } from './telemetryWs.mjs';
import { lmsSmartHandlers } from './lmsSmartRoutes.mjs';
import { courseHandlers, syncStudentProjectsIndexToR2, syncPracticeLogsToR2 } from './courseHelpers.mjs';

const resolvePort = async (preferredPort = 8787) => {
  const net = await import('node:net');
  return await new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(preferredPort + 1));
    server.listen(preferredPort, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
};

const resolveAvailablePort = async (preferredPort) => {
  const startPort = Number(preferredPort) || 8787;
  for (let offset = 0; offset < 25; offset++) {
    const port = startPort + offset;
    const isAvailable = await new Promise((resolve) => {
      const tester = net.createServer();
      tester.once('error', () => resolve(false));
      tester.listen(port, '127.0.0.1', () => {
        tester.close(() => resolve(true));
      });
    });
    if (isAvailable) return port;
  }
  return startPort;
};

const configuredPort = process.env.CODEARENA_PORT || process.env.PORT;
const preferredPort = Number(configuredPort || 8787);
const PORT = configuredPort ? preferredPort : await resolveAvailablePort(preferredPort);
if (PORT !== preferredPort) {
  console.warn(`CodeArena port ${preferredPort} is busy; using ${PORT} instead.`);
} else {
  console.log(`CodeArena configured port: ${PORT}`);
}
const PRODUCTION = process.env.NODE_ENV === 'production' || process.env.CODEARENA_PRODUCTION === '1';
const HOST = process.env.CODEARENA_HOST || (PRODUCTION ? '0.0.0.0' : '127.0.0.1');
const ALLOW_NATIVE_SANDBOX = process.env.CODEARENA_ALLOW_NATIVE_SANDBOX === '1';
const ROOT = process.cwd();
const RUN_ROOT = path.join(DATA_DIR, 'runs');
const REDIS_URL = process.env.CODEARENA_REDIS_URL || 'redis://127.0.0.1:6379/0';
const REDIS_URLS = parseRedisUrls(process.env.CODEARENA_REDIS_URLS || process.env.CODEARENA_REDIS_URL || 'redis://127.0.0.1:6379/0');
const REDIS_QUEUE_KEY = process.env.CODEARENA_REDIS_QUEUE_KEY || 'codearena:submissions';
const SANDBOX_RUNTIME = process.env.CODEARENA_SANDBOX_RUNTIME || '';
const REQUIRE_REDIS = process.env.CODEARENA_EXTERNAL_WORKER === '1' || process.env.CODEARENA_REDIS_REQUIRED === '1';
const SSO_SECRET = process.env.CODEARENA_SSO_JWT_SECRET || '';
const JWT_SECRET = process.env.CODEARENA_JWT_SECRET || 'change-me-in-production';
const DEMO_SEED = process.env.CODEARENA_SEED_DEMO === '1';
await mkdir(RUN_ROOT, { recursive: true });
if (PRODUCTION) {
  const jwt = process.env.CODEARENA_JWT_SECRET || '';
  const worker = process.env.CODEARENA_WORKER_SECRET || '';
  if (jwt.length < 32 || jwt === 'change-me-in-production') throw new Error('Production requires CODEARENA_JWT_SECRET of at least 32 characters');
  if (worker.length < 24 || worker === 'change-me-in-production') throw new Error('Production requires a strong CODEARENA_WORKER_SECRET');
  if (!process.env.DATABASE_URL && process.env.CODEARENA_ALLOW_SQLITE_PRODUCTION !== '1') throw new Error('Production requires DATABASE_URL for PostgreSQL; SQLite production is disabled');
  if (process.env.CODEARENA_DOCKER !== '1' && !ALLOW_NATIVE_SANDBOX && process.env.CODEARENA_EXTERNAL_WORKER !== '1' && !process.env.JUDGE0_URL) {
    throw new Error('Production requires CODEARENA_DOCKER=1 for the authoritative sandbox');
  }
  if (!process.env.CODEARENA_CORS_ORIGIN || process.env.CODEARENA_CORS_ORIGIN === '*') throw new Error('Production requires an explicit CODEARENA_CORS_ORIGIN; wildcard CORS is disabled');
  if (REQUIRE_REDIS && !process.env.CODEARENA_REDIS_URL) throw new Error('Redis URL is required when external workers are enabled');
}

const ensureDockerRuntime = async () => {
  if (process.env.CODEARENA_DOCKER !== '1') return;
  const ok = await dockerAvailable();
  if (!ok) {
    if (PRODUCTION) {
      throw new Error('CodeArena startup requires Docker Desktop/Engine to be running because CODEARENA_DOCKER=1 is enabled.');
    }
    console.warn('Docker daemon is unavailable; CodeArena sandbox execution will fail closed.');
    return;
  }
  console.log('CodeArena Docker sandboxing is enabled and Docker is available.');
};

const now = () => new Date().toISOString();
const stmt = (sql) => db.prepare(sql);
const safeJson = (x, fallback = {}) => { try { return JSON.parse(x); } catch { return fallback; } };
const norm = (s='') => String(s ?? '').replace(/\r\n/g,'\n').replace(/\r/g,'\n').trim();
const normTokens = (s='') => String(s ?? '').replace(/\r/g,'').trim().split(/\s+/).join(' ');
const hashPassword = (p) => { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(p,salt,64).toString('hex')}`; };
const verifyPassword = (p,h) => { const [salt,hex] = String(h||'').split(':'); if(!salt||!hex)return false; const a=scryptSync(p,salt,64),b=Buffer.from(hex,'hex'); return a.length===b.length&&timingSafeEqual(a,b); };
const signToken = (payload,ttlMs=8*60*60*1000) => { const body=Buffer.from(JSON.stringify({...payload,exp:Date.now()+ttlMs})).toString('base64url'); return `${body}.${createHmac('sha256',process.env.CODEARENA_JWT_SECRET||'change-me-in-production').update(body).digest('base64url')}`; };
const verifyToken = (token, secret=JWT_SECRET) => { try { const [body,sig]=String(token||'').split('.'); if(!body||!sig||!secret)return null; const expected=createHmac('sha256',secret).update(body).digest('base64url'); const a=Buffer.from(sig); const b=Buffer.from(expected); if(a.length!==b.length||!timingSafeEqual(a,b))return null; const p=JSON.parse(Buffer.from(body,'base64url')); if(!p.exp || p.exp<=Date.now())return null; return p; } catch{return null;} };

const seed = async () => {
  const insU=stmt('INSERT OR IGNORE INTO users(id,name,role,usn,password_hash,active,created_at) VALUES(?,?,?,?,?,?,?)');
  for(const u of [['demo-student','Demo Student','STUDENT','1CU23CS001','student123'],['demo-faculty','Demo Faculty','FACULTY','FAC001','faculty123'],['demo-admin','CodeArena Admin','SUPER_ADMIN','ADMIN001','admin123'],['lab-agent','Lab Station Agent','LAB_INSTRUCTOR','LAB001','lab123']]) await insU.run(u[0],u[1],u[2],u[3],hashPassword(u[4]),1,now());
  const subjects=[['subj_py','PRG301','Advanced Python & Algorithmic Design','School of Engineering (MCA / CS)','python','Deepak B (Faculty Lead)','High-performance Python and algorithms.',1],['subj_java','OOP202','Enterprise Systems & Java Architecture','School of Engineering','java','Dr. Anita Desai','Java architecture and concurrency.',1],['subj_cpp','SYS101','Systems Programming & Operating Engines','School of Engineering','cpp','Vinay Varma','Modern C++ systems programming.',1]];
  const is=stmt('INSERT OR IGNORE INTO subjects VALUES(?,?,?,?,?,?,?,?)'); for(const s of subjects) await is.run(...s);
  const probs=[
    ['prob_101','subj_py','Array Range Sum Query','EASY','Prefix Sums',100,2000,256,'Given N integers, print their sum.','5\n10 20 30 40 50','150',JSON.stringify({python:`import sys\na=sys.stdin.read().split(); n=int(a[0]); print(sum(map(int,a[1:n+1])))`,cpp:`#include <iostream>\nint main(){int n;if(!(std::cin>>n))return 0;long long s=0,x;for(int i=0;i<n;i++){std::cin>>x;s+=x;}std::cout<<s<<"\\n";}`,java:`import java.util.*; public class Solution{public static void main(String[]x){Scanner s=new Scanner(System.in);int n=s.nextInt();long z=0;for(int i=0;i<n;i++)z+=s.nextLong();System.out.println(z);}}`,javascript:`const a=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/);let n=+a[0],s=0;for(let i=1;i<=n;i++)s+=+a[i];console.log(s);`,go:`package main; import "fmt"; func main(){var n int;fmt.Scan(&n);var s,x int64;for i:=0;i<n;i++{fmt.Scan(&x);s+=x};fmt.Println(s)}`}),1],
    ['prob_102','subj_java','Concurrent Bank Account Ledger','MEDIUM','Concurrency',150,2500,512,'Apply deposit and withdrawal operations and print final balance.','1000\nDEPOSIT 250\nWITHDRAW 100\nEND','1150',JSON.stringify({java:`import java.util.*; public class Solution{public static void main(String[]a){Scanner s=new Scanner(System.in);long b=s.nextLong();while(s.hasNext()){String op=s.next();if(op.equals("END"))break;long n=s.nextLong();if(op.equals("DEPOSIT"))b+=n;else b-=n;}System.out.println(b);}}`}),1],
    ['prob_103','subj_cpp','Fast Matrix Transpose','HARD','Matrices',200,1000,128,'Transpose an N x M matrix.','2 3\n1 2 3\n4 5 6','1 4\n2 5\n3 6',JSON.stringify({cpp:`#include <iostream>\n#include <vector>\nint main(){int n,m;std::cin>>n>>m;std::vector<std::vector<int>>a(n,std::vector<int>(m));for(auto&r:a)for(auto&x:r)std::cin>>x;for(int j=0;j<m;j++){for(int i=0;i<n;i++)std::cout<<a[i][j]<<(i+1==n?'\\n':' ');}}`}),1]
  ];
  const ip=stmt('INSERT OR IGNORE INTO problems(id,subject_id,title,difficulty,category,points,time_limit_ms,memory_limit_mb,statement,sample_input,sample_output,starter_codes,published,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for(const p of probs){await ip.run(...p.slice(0,12),1,'demo-faculty',now(),now()); const tests=p[0]==='prob_101'?[['1','5\n10 20 30 40 50','150',0],['2','4\n1 2 3 4','10',0],['3','1\n42','42',1]]:p[0]==='prob_102'?[['1','1000\nDEPOSIT 250\nWITHDRAW 100\nEND','1150',0],['2','0\nDEPOSIT 1000\nWITHDRAW 250\nEND','750',1]]:[['1','2 3\n1 2 3\n4 5 6','1 4\n2 5\n3 6',0],['2','1 1\n42','42',1]]; const it=stmt('INSERT OR IGNORE INTO test_cases(id,problem_id,test_case_number,input,expected_output,is_hidden,weight) VALUES(?,?,?,?,?,?,?)'); for(const t of tests) await it.run(`${p[0]}_${t[0]}`,p[0],Number(t[0]),t[1],t[2],t[3],1); }
  if(!(await stmt('SELECT 1 FROM stations LIMIT 1').get())){
    const ins=stmt('INSERT INTO stations(id,station_number,ip_address,row_name,os,cpu_cores,ram_gb,gpu_model,sandbox_runtime,status,cpu_usage_pct,ram_usage_pct,student_usn,student_name,subject_code,language,current_problem_title,session_minutes,active_minutes,idle_minutes,total_submissions,accepted_submissions,last_heartbeat,incident_notes,agent_token,hardware_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for(let i=1;i<=60;i++){
      const status=i<=2?'RUNNING_SANDBOX':i===3?'MAINTENANCE':i===4?'OFFLINE':'OPERATIONAL';
      await ins.run(`PC-${String(i).padStart(2,'0')}`,i,`10.20.4.${100+i}`,`Row ${String.fromCharCode(65+Math.floor((i-1)/12))}`,i%2?'Ubuntu 24.04 LTS':'Windows 11 Pro',16,32,i%2?'Intel UHD 770':'NVIDIA RTX 4060','gVisor-ready',status,0,0,null,null,null,null,null,0,0,0,0,0,now(),null,randomBytes(32).toString('hex'),JSON.stringify({manufacturer:'Lab PC',model:'CodeArena Station'}));
    }
  }
  await stmt("UPDATE stations SET status='OPERATIONAL' WHERE station_number BETWEEN 5 AND 60 AND status='OFFLINE'").run();

  // Bridge the portal/LMS identity into CodeArena. The external_id is the portal's
  // stable user id; it avoids creating a second student/faculty identity in CodeArena.
  const portalUsers=[
    ['usr_std_01','Arjun Kumar','STUDENT','24MCA003','student@chanakya.edu'],
    ['usr_fac_01','Deepak B','FACULTY','CUP2025/00303','faculty@chanakya.edu'],
    ['usr_coord_01','Dr. Anita Desai','COORDINATOR','CUP2022/00084','coordinator@chanakya.edu'],
    ['usr_lab_01','Vinay Varma','LAB_INSTRUCTOR','CUP2024/00112','lab@chanakya.edu'],
    ['usr_adm_01','Dr. R. Sharma','SUPER_ADMIN','CUA2021/00001','admin@chanakya.edu']
  ];
  const up=stmt('UPDATE users SET external_id=? WHERE id=?');
  for(const u of portalUsers){
    const existing=await stmt('SELECT id FROM users WHERE id=?').get(u[0]);
    if(existing) await up.run(u[0],u[0]);
    else await stmt('INSERT OR IGNORE INTO users(id,name,role,usn,password_hash,active,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)').run(u[0],u[1],u[2],u[3],hashPassword('portal-managed'),1,now(),u[0]);
  }

  // Keep lab stations in clean standby until real students check in or start assessments

  // Seed new Smart LMS courses table
  const demoCourses=[
    ['course_prg301','PRG301','Advanced Python & Algorithmic Design','python','Odd 2026-27','usr_fac_01',60],
    ['course_oop202','OOP202','Enterprise Systems & Java Architecture','java','Odd 2026-27','usr_coord_01',60],
    ['course_sys101','SYS101','Systems Programming & Operating Engines','cpp','Odd 2026-27','usr_lab_01',60]
  ];
  const ic=stmt('INSERT OR IGNORE INTO courses(id,code,title,language,semester,faculty_id,max_seats,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)');
  for(const c of demoCourses) await ic.run(...c,now(),now());

  // Seed active Smart LMS enrollments for development/demo students
  const smartStudents=await stmt("SELECT id FROM users WHERE role='STUDENT' AND active=1").all();
  const ie=stmt('INSERT OR IGNORE INTO enrollments(id,student_id,course_id,status,enrolled_at) VALUES(?,?,?,?,?)');
  for(const student of smartStudents){
    for(const c of demoCourses){
      await ie.run(`enroll_${student.id}_${c[0]}`,student.id,c[0],'ACTIVE',now());
    }
  }

  // Seed initial published Smart LMS assessments so student dashboard works out of the box
  await stmt('INSERT OR IGNORE INTO assessments(id,course_id,created_by,title,assessment_type,creation_mode,topic_tags,problem_statement,starter_code,total_marks,logic_weight_pct,quality_weight_pct,duration_minutes,strict_tab_lock,is_published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'asmt_prg301_demo','course_prg301','usr_fac_01','Lab Assessment 1: Array Range Sum','LAB_TEST','MANUAL','Arrays,Prefix Sums',
    '## Array Range Sum\n\nRead `N` followed by `N` space-separated integers from standard input and print their sum.\n\n### Example\nInput:\n```\n5\n10 20 30 40 50\n```\nOutput:\n```\n150\n```',
    'import sys\n\ndef solve():\n    data = sys.stdin.read().split()\n    if not data:\n        return\n    n = int(data[0])\n    nums = list(map(int, data[1:n+1]))\n    print(sum(nums))\n\nif __name__ == "__main__":\n    solve()\n',
    100,70,30,60,1,1,now(),now()
  );
  await stmt('INSERT OR IGNORE INTO assessment_test_cases(id,assessment_id,input_data,expected_output,is_hidden,marks_weight) VALUES(?,?,?,?,?,?)').run('asmt_prg301_demo_tc1','asmt_prg301_demo','5\n10 20 30 40 50','150',0,1);
  await stmt('INSERT OR IGNORE INTO assessment_test_cases(id,assessment_id,input_data,expected_output,is_hidden,marks_weight) VALUES(?,?,?,?,?,?)').run('asmt_prg301_demo_tc2','asmt_prg301_demo','4\n1 2 3 4','10',1,1);

  await stmt('INSERT OR IGNORE INTO assessments(id,course_id,created_by,title,assessment_type,creation_mode,topic_tags,problem_statement,starter_code,total_marks,logic_weight_pct,quality_weight_pct,duration_minutes,strict_tab_lock,is_published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'asmt_prg301_recur','course_prg301','usr_fac_01','Lab Assessment 2: Recursive Fibonacci Check','LAB_TEST','MANUAL','Recursion,Dynamic Programming',
    '## Fibonacci N-th Term\n\nGiven an integer `N` (`0 <= N <= 30`), print the N-th Fibonacci number where `F(0) = 0`, `F(1) = 1`.\n\n### Example\nInput:\n```\n7\n```\nOutput:\n```\n13\n```',
    'import sys\n\ndef fib(n: int) -> int:\n    if n <= 1:\n        return n\n    a, b = 0, 1\n    for _ in range(2, n + 1):\n        a, b = b, a + b\n    return b\n\ndef solve():\n    raw = sys.stdin.read().strip()\n    if not raw:\n        return\n    print(fib(int(raw)))\n\nif __name__ == "__main__":\n    solve()\n',
    100,70,30,45,1,1,now(),now()
  );
  await stmt('INSERT OR IGNORE INTO assessment_test_cases(id,assessment_id,input_data,expected_output,is_hidden,marks_weight) VALUES(?,?,?,?,?,?)').run('asmt_prg301_recur_tc1','asmt_prg301_recur','7','13',0,1);
  await stmt('INSERT OR IGNORE INTO assessment_test_cases(id,assessment_id,input_data,expected_output,is_hidden,marks_weight) VALUES(?,?,?,?,?,?)').run('asmt_prg301_recur_tc2','asmt_prg301_recur','10','55',1,1);

  await stmt('INSERT OR IGNORE INTO assessments(id,course_id,created_by,title,assessment_type,creation_mode,topic_tags,problem_statement,starter_code,total_marks,logic_weight_pct,quality_weight_pct,duration_minutes,strict_tab_lock,is_published,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    'asmt_oop202_demo','course_oop202','usr_coord_01','Java Enterprise Ledger Evaluation','LAB_TEST','MANUAL','Concurrency,Collections',
    '## Bank Ledger Processor\n\nProcess `DEPOSIT X` and `WITHDRAW X` commands until `END` and print the final balance.',
    'import java.util.*;\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner s = new Scanner(System.in);\n        long b = s.nextLong();\n        while (s.hasNext()) {\n            String op = s.next();\n            if (op.equals("END")) break;\n            long n = s.nextLong();\n            b = op.equals("DEPOSIT") ? b + n : b - n;\n        }\n        System.out.println(b);\n    }\n}\n',
    100,70,30,60,1,1,now(),now()
  );
  await stmt('INSERT OR IGNORE INTO assessment_test_cases(id,assessment_id,input_data,expected_output,is_hidden,marks_weight) VALUES(?,?,?,?,?,?)').run('asmt_oop202_demo_tc1','asmt_oop202_demo','1000\nDEPOSIT 250\nWITHDRAW 100\nEND','1150',0,1);

  // Time records & activity logs are driven 100% by live student telemetry sessions (no hardcoded demo rows)

  const demoTickets=[
    ['demo-ticket-pc03','PC-03','KEYBOARD_MOUSE','MEDIUM','Keyboard replacement scheduled after repeated key failures.','demo-faculty',now(),'OPEN','lab-agent',null],
    ['demo-ticket-pc04','PC-04','SANDBOX_CONTAINER','LOW','Sandbox image refresh completed; station is back in service.','lab-agent',new Date(Date.now()-2*60*60_000).toISOString(),'RESOLVED','demo-admin',new Date(Date.now()-60*60_000).toISOString()]
  ];
  const insertTicket=stmt('INSERT OR IGNORE INTO tickets(id,station_id,category,severity,description,reported_by,reported_at,status,assigned_to,resolved_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for(const ticket of demoTickets) await insertTicket.run(...ticket);

  // LMS academic catalog and the initial CodeArena course offerings.
  const termId='term_2026_27_odd';
  await stmt('INSERT OR IGNORE INTO academic_terms(id,code,name,starts_at,ends_at,status,created_at) VALUES(?,?,?,?,?,?,?)').run(termId,'2026-27-ODD','Odd Semester 2026-27','2026-07-01T00:00:00.000Z','2026-12-31T23:59:59.999Z','ACTIVE',now());
  const subjectsForLms=await stmt('SELECT id,code,name,school,description FROM subjects').all();
  for(const sub of subjectsForLms){
    const courseId=`course_${sub.code.toLowerCase()}`;
    await stmt('INSERT OR IGNORE INTO lms_courses(id,course_code,title,description,credits,subject_id,department,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(courseId,sub.code,sub.name,sub.description||'',3,sub.id,sub.school||'School of Computer Science & Applications',1,now(),now());
    const sectionId=`section_${sub.code.toLowerCase()}_2026_27_a`;
    await stmt('INSERT OR IGNORE INTO lms_sections(id,course_id,term_id,section_code,room,schedule_json,capacity,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(sectionId,courseId,termId,'A','CodeArena Lab',JSON.stringify({days:['MON','WED'],start:'09:00',end:'11:00'}),60,'ACTIVE',now());
    const facultyExternal=sub.code==='PRG301'?'usr_fac_01':sub.code==='SYS101'?'usr_lab_01':'usr_coord_01';
    const faculty=await stmt('SELECT id FROM users WHERE external_id=?').get(facultyExternal);
    if(faculty) await stmt('INSERT OR IGNORE INTO lms_faculty_assignments(id,section_id,user_id,assignment_role,assigned_at,active) VALUES(?,?,?,?,?,?)').run(randomUUID(),sectionId,faculty.id,'FACULTY',now(),1);
    if(sub.code==='PRG301'){
      // Seed all development/test students into the default PRG301 section so the
      // legacy CodeArena API tests and the portal's demo student share LMS scope.
      const students=await stmt("SELECT id FROM users WHERE role='STUDENT' AND active=1").all();
      for(const student of students) await stmt('INSERT OR IGNORE INTO lms_enrollments(id,section_id,user_id,enrollment_status,enrolled_at) VALUES(?,?,?,?,?)').run(randomUUID(),sectionId,student.id,'ENROLLED',now());
    }
    const probs=await stmt('SELECT id FROM problems WHERE subject_id=? ORDER BY title').all(sub.id);
    for(const pr of probs) await stmt('INSERT OR IGNORE INTO lms_course_problems(id,section_id,problem_id,assessment_type,available_from,required,max_attempts,weight,published,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),sectionId,pr.id,'PRACTICE',now(),1,0,1,1,faculty?.id||'demo-faculty',now());
  }
};
await db.init();
if ((!PRODUCTION && !process.env.DATABASE_URL) || DEMO_SEED) await seed();

// Optional production bootstrap: creates exactly one initial admin when explicitly configured.
// This avoids shipping demo accounts while still making a fresh PostgreSQL deployment operable.
if (PRODUCTION && process.env.CODEARENA_BOOTSTRAP_ADMIN_USN && process.env.CODEARENA_BOOTSTRAP_ADMIN_PASSWORD) {
  const adminUsn=String(process.env.CODEARENA_BOOTSTRAP_ADMIN_USN).trim();
  const adminPassword=String(process.env.CODEARENA_BOOTSTRAP_ADMIN_PASSWORD);
  if(adminPassword.length < 12) throw new Error('CODEARENA_BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters');
  const existing=await stmt('SELECT id FROM users WHERE usn=?').get(adminUsn);
  if(!existing) {
    const adminId=process.env.CODEARENA_BOOTSTRAP_ADMIN_ID || `bootstrap-admin-${randomUUID()}`;
    const adminName=process.env.CODEARENA_BOOTSTRAP_ADMIN_NAME || 'CodeArena Administrator';
    await stmt('INSERT INTO users(id,name,role,usn,password_hash,active,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)').run(adminId,adminName,'SUPER_ADMIN',adminUsn,hashPassword(adminPassword),1,now(),adminId);
  }
}

try{const legacy=await stmt("SELECT id FROM stations WHERE agent_token LIKE 'agent-%'").all();for(const st of legacy) await stmt('UPDATE stations SET agent_token=? WHERE id=?').run(randomBytes(32).toString('hex'),st.id);}catch{}

await ensureDockerRuntime();

const queues = new Map();
const queue = { pending: [], running: 0, concurrency: Number(process.env.CODEARENA_WORKERS||4), enqueue(job){this.pending.push(job); this.pump();}, pump(){while(this.running<this.concurrency&&this.pending.length){const j=this.pending.shift();this.running++;Promise.resolve().then(j).catch(()=>{}).finally(()=>{this.running--;this.pump();});}} };

const interactiveSessions = new Map();
const activeBrowserSessions = new Map(); // sessionId -> { stationId, studentId, studentUsn, studentName, subjectCode, language, currentProblemTitle, mode, startedAt, lastHeartbeat, activeSeconds, assignedSetIndex, liveCode }

function pruneAndListBrowserSessions() {
  const cutoff = Date.now() - 3 * 60_000;
  for (const [k, s] of activeBrowserSessions.entries()) {
    if (Date.parse(s.lastHeartbeat || 0) < cutoff) {
      activeBrowserSessions.delete(k);
    }
  }
  return Array.from(activeBrowserSessions.values()).map((s) => ({
    id: s.sessionId,
    stationId: s.stationId,
    stationNumber: 0,
    ipAddress: s.mode === 'EXAM' ? 'Remote' : 'Browser IDE',
    rowName: s.mode,
    status: 'RUNNING',
    studentUsn: s.studentUsn,
    studentName: s.studentName,
    subjectCode: s.subjectCode,
    language: s.language,
    currentProblemTitle: s.currentProblemTitle,
    assignedSetIndex: s.assignedSetIndex || 1,
    sessionMode: s.mode,
    startedAt: s.startedAt,
    sessionMinutes: Math.max(1, Math.floor((Date.now() - Date.parse(s.startedAt || now())) / 60_000)),
    activeMinutes: Math.max(1, Math.floor(Number(s.activeSeconds || 0) / 60)),
    idleMinutes: 0,
    totalSubmissions: Number(s.totalSubmissions || 0),
    acceptedSubmissions: Number(s.acceptedSubmissions || 0),
    lastActiveTime: s.lastHeartbeat,
    lastHeartbeat: s.lastHeartbeat,
  }));
}

async function listCombinedActiveStudentSessions() {
  const stationRows = await stmt(
    "SELECT id,station_number,ip_address,row_name,os,cpu_cores,ram_gb,gpu_model,sandbox_runtime,status,cpu_usage_pct,ram_usage_pct,student_usn,student_name,subject_code,language,current_problem_title,assigned_set_index,session_minutes,active_minutes,idle_minutes,total_submissions,accepted_submissions,last_heartbeat,incident_notes,hardware_json FROM stations WHERE status IN ('RUNNING_SANDBOX','RUNNING','ACTIVE') AND (student_usn IS NOT NULL OR student_name IS NOT NULL) ORDER BY station_number"
  ).all();
  const normalizedStations = stationRows.map((r) => ({
    ...r,
    stationId: r.id,
    stationNumber: r.station_number,
    ipAddress: r.ip_address,
    studentUsn: r.student_usn,
    studentName: r.student_name,
    subjectCode: r.subject_code,
    currentProblemTitle: r.current_problem_title,
    assignedSetIndex: r.assigned_set_index || 1,
    sessionMinutes: r.session_minutes,
    activeMinutes: r.active_minutes,
    idleMinutes: r.idle_minutes,
    totalSubmissions: r.total_submissions,
    acceptedSubmissions: r.accepted_submissions,
    lastActiveTime: r.last_heartbeat,
    lastHeartbeat: r.last_heartbeat,
    sessionMode: 'LAB',
    startedAt: r.last_heartbeat
      ? new Date(Date.parse(r.last_heartbeat) - Math.max(1, Number(r.session_minutes || 1)) * 60_000).toISOString()
      : now(),
  }));
  return [...normalizedStations, ...pruneAndListBrowserSessions()];
}

async function broadcastActiveSessionsSnapshot() {
  try {
    const sessions = await listCombinedActiveStudentSessions();
    broadcastTelemetryEvent('ACTIVE_SESSIONS_SNAPSHOT', { sessions });
  } catch {}
}
async function startInteractiveDocker(language, source, initialStdin = '') {
  if (process.env.CODEARENA_DOCKER === '0' || !(await dockerAvailable())) {
    return startFallbackInteractiveSession(language, source, initialStdin, interactiveSessions);
  }
  let sandbox;
  try {
    sandbox = await startDockerInteractive(language, source, { root: RUN_ROOT, timeoutMs: 10 * 60 * 1000 });
  } catch (error) {
    console.warn('Docker interactive start failed, falling back to sandbox runner:', error.message);
    return startFallbackInteractiveSession(language, source, initialStdin, interactiveSessions);
  }

  const id = sandbox.id;
  const session = {
    id,
    child: sandbox.child,
    started: Date.now(),
    subscribers: new Set(),
    outputBytes: 0,
    closed: false,
    userId: null,
    cleanup: sandbox.cleanup,
    timeout: sandbox.timeout
  };
  interactiveSessions.set(id, session);

  const emit = (type, text = '', exitCode = 0) => {
    const payload = JSON.stringify({ type, text, exitCode, timeMs: Date.now() - session.started });
    for (const res of session.subscribers) {
      try { res.write(`data: ${payload}\n\n`); } catch {}
    }
  };
  const cleanup = async () => {
    if (session.closed) return;
    session.closed = true;
    clearTimeout(session.timeout);
    interactiveSessions.delete(id);
    try { session.child.kill('SIGKILL'); } catch {}
    await session.cleanup();
  };

  session.child.stdout.on('data', data => {
    const text = data.toString();
    session.outputBytes += Buffer.byteLength(text);
    if (session.outputBytes <= 1_000_000) emit('stdout', text);
    else {
      emit('stderr', 'Output limit exceeded');
      void cleanup();
    }
  });
  session.child.stderr.on('data', data => {
    const text = data.toString();
    session.outputBytes += Buffer.byteLength(text);
    if (session.outputBytes <= 1_000_000) emit('stderr', text);
  });
  session.child.on('error', error => {
    emit('stderr', error.message || 'Interactive sandbox failed');
    emit('exit', '', 1);
    void cleanup();
  });
  session.child.on('close', code => {
    if (!session.closed) {
      emit('exit', '', code ?? 1);
      void cleanup();
    }
  });

  if (initialStdin) session.child.stdin.write(String(initialStdin));
  return id;
}
async function redisQueueLength(){
  try {
    let total = 0;
    for (const k of DEFAULT_PRIORITY_QUEUES) {
      total += Number(await redisCommand(REDIS_URL, ['LLEN', k])) || 0;
    }
    return total;
  } catch {
    return 0;
  }
}
async function redisHealthy(){try{return String(await redisCommand(REDIS_URL,['PING'])).toUpperCase()==='PONG';}catch{return false;}}
async function enqueueExternalSubmission(id, priority = 'standard'){
  if(!(await redisHealthy()))throw Object.assign(new Error('Redis queue unavailable; submission was not accepted'),{status:503});
  const qKey = priority === 'priority' ? 'codearena:submissions:priority' : 'codearena:submissions:standard';
  await redisMultiPush(REDIS_URLS, qKey, id);
  void redisMultiPush(REDIS_URLS, 'codearena:submissions', id).catch(() => {});
}

function commandFor(language, dir){
  const f=path.join(dir,'Main');
  switch(language){
    case 'python': return {file:'main.py', compile:null, run:['python3',[path.join(dir,'main.py')]]};
    case 'javascript': return {file:'main.js', compile:null, run:['node',[path.join(dir,'main.js')]]};
    case 'cpp': return {file:'main.cpp', compile:['g++',['-std=c++20','-O2','-pipe',path.join(dir,'main.cpp'),'-o',f]], run:[f,[]]};
    case 'c': return {file:'main.c', compile:['gcc',['-std=c17','-O2','-pipe',path.join(dir,'main.c'),'-o',f]], run:[f,[]]};
    case 'java': return {file:'Solution.java', compile:['javac',[path.join(dir,'Solution.java')]], run:['java',['-cp',dir,'Solution']]};
    case 'go': return {file:'main.go', compile:['go',['build','-o',f,path.join(dir,'main.go')]], run:[f,[]]};
    case 'rust': return {file:'main.rs', compile:['rustc',['-O',path.join(dir,'main.rs'),'-o',f]], run:[f,[]]};
    case 'typescript': return {file:'main.ts', compile:['tsc',['--target','ES2022','--module','commonjs','--strict','false','--outDir',path.join(dir,'out'),path.join(dir,'main.ts')]], run:['node',[path.join(dir,'out','main.js')]]};
    case 'csharp': return {file:'Program.cs', compile:['dotnet',['build',path.join(dir,'Program.cs'),'-o',path.join(dir,'out')]], run:['dotnet',[path.join(dir,'out','Program.dll')]]};
    case 'php': return {file:'main.php', compile:null, run:['php',[path.join(dir,'main.php')]]};
    case 'ruby': return {file:'main.rb', compile:null, run:['ruby',[path.join(dir,'main.rb')]]};
    case 'kotlin': return {file:'Main.kt', compile:['kotlinc',[path.join(dir,'Main.kt'),'-include-runtime','-d',path.join(dir,'main.jar')]], run:['java',['-jar',path.join(dir,'main.jar')]]};
    case 'swift': return {file:'main.swift', compile:['swiftc',[path.join(dir,'main.swift'),'-o',f]], run:[f,[]]};
    case 'dart': return {file:'main.dart', compile:null, run:['dart',[path.join(dir,'main.dart')]]};
    case 'r': return {file:'main.R', compile:null, run:['Rscript',[path.join(dir,'main.R')]]};
    case 'bash': return {file:'main.sh', compile:null, run:['bash',[path.join(dir,'main.sh')]]};
    case 'lua': return {file:'main.lua', compile:null, run:['lua',[path.join(dir,'main.lua')]]};
    case 'sql': return {file:'main.sql', compile:null, run:['python3',['-c',`import sqlite3,sys; db=sqlite3.connect(':memory:'); db.row_factory=sqlite3.Row; sql=open(${JSON.stringify(path.join(dir,'main.sql'))},encoding='utf8').read(); cur=db.executescript(sql);
for row in cur.execute('SELECT * FROM sqlite_master WHERE type=\"table\" ORDER BY name'): print(row['name']); db.close()`]]};
    case 'html': return {file:'index.html', compile:null, run:['python3',['-c',`from pathlib import Path; s=Path(${JSON.stringify(path.join(dir,'index.html'))}).read_text(); print('HTML OK' if '<html' in s.lower() else 'HTML validation warning')`]]};
    case 'css': return {file:'style.css', compile:null, run:['python3',['-c',`from pathlib import Path; s=Path(${JSON.stringify(path.join(dir,'style.css'))}).read_text(); print('CSS source accepted ('+str(len(s))+' chars)')`]]};
    default: throw new Error('Unsupported language');
  }
}
async function dockerExecute(language,source,input,limits){
  if (process.env.CODEARENA_DOCKER !== '0' && (await dockerAvailable())) {
    const dockerRes = await runDocker(language,source,input,{time:Number(limits?.time||10000),memory:Number(limits?.memory||256),cpu:Number(limits?.cpu||0.5),maxOutput:limits?.maxOutput},{root:RUN_ROOT});
    const errLower = String(dockerRes?.stderr || '').toLowerCase();
    const isMissingImage = dockerRes?.status === 'SANDBOX_ERROR' || errLower.includes('unable to find image') || errLower.includes('pull access denied') || errLower.includes('no such image');
    if (PRODUCTION || !isMissingImage) {
      return {
        ...dockerRes,
        executionMode: 'docker',
        executionLabel: 'Docker Sandbox (Live)',
        fallbackReason: null,
      };
    }
    const fallbackRes = await executeCodeUnified(language,source,input,limits);
    return {
      ...fallbackRes,
      executionMode: fallbackRes.executionMode || 'fallback',
      executionLabel: fallbackRes.executionLabel || 'Server Mock Fallback',
      fallbackReason: dockerRes?.stderr || 'Sandbox Image Missing',
    };
  }
  const fallbackReason = process.env.CODEARENA_DOCKER === '0' ? 'Docker Disabled (CODEARENA_DOCKER=0)' : 'Docker Daemon Offline';
  const fallbackRes = await executeCodeUnified(language,source,input,limits);
  return {
    ...fallbackRes,
    executionMode: fallbackRes.executionMode || 'fallback',
    executionLabel: fallbackRes.executionLabel || 'Server Mock Fallback',
    fallbackReason: fallbackRes.fallbackReason || fallbackReason,
  };
}

function quality(source){const lines=source.split('\n').length;const complexity=(source.match(/\b(for|while|foreach|map|filter)\b/g)||[]).length;const comments=(source.match(/\/\/|#|\/\*/g)||[]).length;const score=Math.max(0,Math.min(100,100-Math.min(35,complexity*3)-Math.min(20,Math.floor(lines/120)*5)+Math.min(10,comments)));return {score,lines,complexity,comments};}
function fingerprint(source){return analyzePlagiarism(source,source).tokensA;}
function similarity(a,b){return analyzePlagiarism(a,b).score;}
async function processSubmission(id){
  const row=await stmt('SELECT s.*,p.subject_id,p.points,p.time_limit_ms,p.memory_limit_mb,p.title FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.id=?').get(id);
  if(!row)return;
  const tests=await stmt('SELECT * FROM test_cases WHERE problem_id=? ORDER BY test_case_number').all(row.problem_id);
  let passed=0,max=0,peak=0,verdict='ACCEPTED';
  for(const t of tests){
    const r=await dockerExecute(row.language,row.source_code,t.input,{time:row.time_limit_ms,memory:row.memory_limit_mb,maxOutput:1000000});
    max=Math.max(max,r.timeMs||0); peak=Math.max(peak,r.memoryMb||0);
    if(r.status!=='SUCCESS'){verdict=r.status;break;}
    if(norm(r.stdout)!==norm(t.expected_output) && normTokens(r.stdout)!==normTokens(t.expected_output)){verdict='WRONG_ANSWER';break;}
    passed++;
  }
  const total=tests.length; const marks=Math.round((passed/Math.max(total,1))*row.points*100)/100;
  await stmt('UPDATE submissions SET verdict=?,passed=?,total=?,runtime_ms=?,memory_mb=?,marks=?,queue_status=?,queue_started_at=NULL WHERE id=?').run(verdict,passed,total,max,peak,marks,'COMPLETED',id);
  const subjectCode=(await stmt('SELECT code FROM subjects WHERE id=?').get(row.subject_id))?.code||'';
  const existingGrade=await stmt('SELECT id FROM gradebook WHERE user_id=? AND assessment_type=? AND assessment_id=?').get(row.user_id,'CODEARENA',row.problem_id);
  if(existingGrade) await stmt('UPDATE gradebook SET marks=?,max_marks=?,updated_at=? WHERE id=? AND locked=0').run(marks,row.points,now(),existingGrade.id); else await stmt('INSERT INTO gradebook VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),row.user_id,subjectCode,'CODEARENA',row.problem_id,marks,row.points,0,0,now());
  await notify(row.user_id,'Submission evaluated',`${row.title}: ${verdict} (${marks}/${row.points})`,verdict==='ACCEPTED'?'SUCCESS':'WARNING');
  await audit(row.user_id,'SUBMIT','SUBMISSION',id,{verdict,passed,total,runtimeMs:max,memoryMb:peak});
  void triggerAutomatedPlagiarismAudit(id);
  return {id,verdict,passed,total,marks};
}

async function triggerAutomatedPlagiarismAudit(submissionId) {
  try {
    const sub = await stmt('SELECT s.*, p.title FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.id=?').get(submissionId);
    if (!sub || !sub.source_code || sub.verdict !== 'ACCEPTED') return;
    const peers = await stmt("SELECT id, user_id, source_code, plagiarism_score FROM submissions WHERE problem_id=? AND user_id!=? AND source_code IS NOT NULL AND verdict='ACCEPTED' ORDER BY created_at DESC LIMIT 50").all(sub.problem_id, sub.user_id);
    let maxScore = 0;
    for (const peer of peers) {
      const analysis = analyzePlagiarism(sub.source_code, peer.source_code);
      const score = analysis.score;
      if (score >= 50) {
        maxScore = Math.max(maxScore, score);
        const reviewId = randomUUID();
        const evidence = {
          engine: 'language-agnostic structural token + Winnowing AST',
          hashMatches: analysis.winnowingHashMatchCount,
          tokensA: analysis.tokensA,
          tokensB: analysis.tokensB,
          flaggedLogicClones: analysis.flaggedLogicClones,
          trigger: 'automated-submission-hook'
        };
        await stmt("INSERT INTO plagiarism_reviews (id, submission_id, compared_submission_id, similarity, evidence_json, status, reviewed_by, reviewed_at) VALUES (?, ?, ?, ?, ?, 'FLAGGED', NULL, NULL)").run(
          reviewId, sub.id, peer.id, score, JSON.stringify(evidence)
        );
        await stmt('UPDATE submissions SET plagiarism_score=MAX(COALESCE(plagiarism_score, 0), ?) WHERE id=?').run(score, peer.id);
        const facultyList = await stmt("SELECT id FROM users WHERE role IN ('FACULTY', 'SUPER_ADMIN') AND active=1").all();
        for (const fac of facultyList) {
          await notify(fac.id, 'Plagiarism Alert: High Structural Similarity', `Submission ${sub.id.slice(0, 8)} (${sub.title}) matches student ${peer.user_id} with ${score}% similarity`, 'WARNING');
        }
        broadcastTelemetryEvent('PLAGIARISM_ALERT', {
          reviewId,
          submissionId: sub.id,
          comparedSubmissionId: peer.id,
          problemId: sub.problem_id,
          problemTitle: sub.title,
          similarity: score,
          evidence
        });
      }
    }
    if (maxScore > 0) {
      await stmt('UPDATE submissions SET plagiarism_score=? WHERE id=?').run(maxScore, sub.id);
    }
  } catch (err) {
    console.error('Automated plagiarism audit error:', err.message);
  }
}

const notificationMetaMap = new Map();
const notifiedSessionStarts = new Set();

function inferNotificationRoute(title = '', role = 'STUDENT') {
  const t = String(title || '').toLowerCase();
  const isFaculty = ['FACULTY', 'SUPER_ADMIN', 'COORDINATOR', 'LAB_INSTRUCTOR'].includes(String(role || '').toUpperCase());
  if (isFaculty) {
    if (t.includes('remote exam') || t.includes('proctor') || t.includes('plagiarism') || t.includes('terminated') || t.includes('appeal') || t.includes('re-eval')) {
      return 'codearena:exam';
    }
    if (t.includes('class assignment submission') || t.includes('assignment submission')) {
      return 'codearena:course-assignments';
    }
    return 'codearena:time-analysis';
  }
  if (t.includes('remote assessment') || t.includes('exam') || t.includes('graded')) {
    return 'codearena:exam';
  }
  if (t.includes('notes') || t.includes('assignment')) {
    return 'codearena:practice';
  }
  return 'codearena:practice';
}

async function ensurePortalUser(externalId, name, role, usn) {
  let row = await stmt('SELECT id FROM users WHERE (id=? OR external_id=?) AND active=1').get(externalId, externalId);
  if (row) return row.id;
  const id = `portal-${externalId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  try {
    await stmt('INSERT OR IGNORE INTO users(id,name,role,usn,password_hash,active,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, name, role, usn, hashPassword('portal-managed'), 1, now(), externalId);
  } catch {}
  row = await stmt('SELECT id FROM users WHERE (id=? OR external_id=?) AND active=1').get(id, externalId);
  return row?.id || id;
}

async function audit(userId,action,type,id,details){await stmt('INSERT INTO audit_logs VALUES(?,?,?,?,?,?,?)').run(randomUUID(),userId,action,type,id,JSON.stringify(details||{}),now());}
async function notify(userId,title,message,severity='INFO',meta={}){
  try {
    const id=randomUUID();
    const createdAt=now();
    const targetRoute=meta.targetRoute||inferNotificationRoute(title,meta.roleScope||'STUDENT');
    notificationMetaMap.set(id,{targetRoute,roleScope:meta.roleScope||null});
    if(notificationMetaMap.size>1000){
      const firstKey=notificationMetaMap.keys().next().value;
      if(firstKey)notificationMetaMap.delete(firstKey);
    }
    await stmt('INSERT INTO notifications VALUES(?,?,?,?,?,?,?)').run(id,userId,title,message,severity,null,createdAt);
    broadcastNotification({id,userId,title,message,severity,targetRoute,roleScope:meta.roleScope||'',read:false,read_at:null,createdAt,created_at:createdAt});
    return id;
  } catch (err) {
    console.error('Notification insert error:', err?.message || err);
    return null;
  }
}

async function notifyFacultyUsers(title, message, severity = 'INFO', meta = {}) {
  try {
    const defaultFacId = await ensurePortalUser('usr_fac_01', 'Deepak B', 'FACULTY', 'CUP2025/00303');
    const rows = await stmt("SELECT id FROM users WHERE role IN ('FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR') AND active=1").all();
    const ids = new Set([defaultFacId, ...rows.map((r) => r.id)]);
    await Promise.all([...ids].map((uid) => notify(uid, title, message, severity, { ...meta, roleScope: 'FACULTY' })));
  } catch (err) {
    console.error('Faculty notification error:', err?.message || err);
  }
}

async function notifyStudentUsers(title, message, severity = 'INFO', meta = {}) {
  try {
    const defaultStdId = await ensurePortalUser('usr_std_01', 'Saurav Kumar', 'STUDENT', '25PG00086');
    const rows = await stmt("SELECT id FROM users WHERE role='STUDENT' AND active=1").all();
    const ids = new Set([defaultStdId, ...rows.map((r) => r.id)]);
    await Promise.all([...ids].map((uid) => notify(uid, title, message, severity, { ...meta, roleScope: 'STUDENT' })));
  } catch (err) {
    console.error('Student notification error:', err?.message || err);
  }
}
async function rateLimit(key,max=30,windowMs=60000){const t=Date.now();const r=await stmt('SELECT * FROM rate_limits WHERE key=?').get(key);if(!r||t-Number(r.window_start)>windowMs){await stmt('INSERT OR REPLACE INTO rate_limits VALUES(?,?,?)').run(key,t,1);return true;}if(r.count>=max)return false;await stmt('UPDATE rate_limits SET count=count+1 WHERE key=?').run(key);return true;}

async function auth(req,roles=[]){
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/,'');
  let u=verifyToken(token);
  if(!u && (!PRODUCTION || process.env.CODEARENA_ALLOW_HEADER_AUTH==='1')){
    const externalId=String(req.headers['x-user-id']||'').trim()||'demo-student';
    let row=await stmt('SELECT id,name,role,usn FROM users WHERE (id=? OR external_id=? OR usn=?) AND active=1').get(externalId,externalId,externalId);
    if(!row && externalId && externalId!=='demo-student'){
      const role=String(req.headers['x-user-role']||'STUDENT').toUpperCase();
      const allowed=['SUPER_ADMIN','STUDENT','FACULTY','COORDINATOR','LAB_INSTRUCTOR'].includes(role)?role:'STUDENT';
      const name=String(req.headers['x-user-name']||externalId).slice(0,160);
      const usn=String(req.headers['x-user-usn']||externalId).slice(0,80);
      const id=`portal-${externalId.replace(/[^a-zA-Z0-9_-]/g,'_')}`;
      try{await stmt('INSERT INTO users(id,name,role,usn,password_hash,active,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)').run(id,name,allowed,usn,hashPassword('portal-managed'),1,now(),externalId);}catch{}
      row=await stmt('SELECT id,name,role,usn FROM users WHERE (id=? OR external_id=? OR usn=?) AND active=1').get(id,externalId,usn);
    }
    u=row?{sub:row.id,name:row.name,role:row.role,usn:row.usn}:null;
  }
  if(!u)throw Object.assign(new Error('Authentication required'),{status:401});
  if(roles.length&&!roles.includes(u.role))throw Object.assign(new Error('Forbidden'),{status:403});
  return u;
}

const LMS_MANAGER_ROLES=['SUPER_ADMIN','COORDINATOR'];
const LMS_TEACHING_ROLES=['FACULTY','LAB_INSTRUCTOR','SUPER_ADMIN','COORDINATOR'];
async function lmsSection(id){return stmt('SELECT s.*,c.course_code,c.title course_title,c.subject_id,t.code term_code,t.name term_name FROM lms_sections s JOIN lms_courses c ON c.id=s.course_id JOIN academic_terms t ON t.id=s.term_id WHERE s.id=?').get(id);}
async function lmsCanTeach(user,sectionId){if(LMS_MANAGER_ROLES.includes(user.role))return true;return LMS_TEACHING_ROLES.includes(user.role)&&!!(await stmt('SELECT 1 FROM lms_faculty_assignments WHERE section_id=? AND user_id=? AND active=1').get(sectionId,user.sub));}
async function lmsIsEnrolled(user,sectionId){return !!(await stmt("SELECT 1 FROM lms_enrollments WHERE section_id=? AND user_id=? AND enrollment_status IN ('ENROLLED','COMPLETED')").get(sectionId,user.sub));}
async function lmsAssertSection(user,sectionId,teacher=false){const section=await lmsSection(sectionId);if(!section)throw Object.assign(new Error('LMS section not found'),{status:404});if(LMS_MANAGER_ROLES.includes(user.role))return section;if(teacher&&(await lmsCanTeach(user,sectionId)))return section;if(!teacher&&(await lmsIsEnrolled(user,sectionId)))return section;throw Object.assign(new Error('You are not authorized for this LMS section'),{status:403});}
async function lmsAudit(user,sectionId,eventType,entityId,metadata={}){await stmt('INSERT INTO lms_audit_events VALUES(?,?,?,?,?,?,?)').run(randomUUID(),user.sub,sectionId,eventType,entityId,JSON.stringify(metadata),now());}
async function studentAssignment(user, problemId, sectionId=null, enforceAttempts=true) {
  if(user.role!=='STUDENT') return null;
  const prob=await stmt('SELECT p.id,p.subject_id,s.code subject_code FROM problems p JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.published=1').get(problemId);
  if(!prob) throw Object.assign(new Error('Problem not found'),{status:404});
  let assignment;
  if(sectionId) {
    await lmsAssertSection(user,sectionId,false);
    assignment=await stmt(`SELECT cp.* FROM lms_course_problems cp JOIN lms_sections ls ON ls.id=cp.section_id JOIN lms_courses c ON c.id=ls.course_id WHERE cp.section_id=? AND cp.problem_id=? AND c.course_code=? AND cp.published=1`).get(sectionId,problemId,prob.subject_code);
  } else {
    assignment=await stmt(`SELECT cp.* FROM lms_course_problems cp JOIN lms_sections ls ON ls.id=cp.section_id JOIN lms_courses c ON c.id=ls.course_id JOIN lms_enrollments e ON e.section_id=ls.id WHERE cp.problem_id=? AND c.course_code=? AND cp.published=1 AND e.user_id=? AND e.enrollment_status IN ('ENROLLED','COMPLETED') ORDER BY cp.created_at DESC LIMIT 1`).get(problemId,prob.subject_code,user.sub);
  }
  if(!assignment) throw Object.assign(new Error('LMS enrollment and assignment are required for this CodeArena problem'),{status:403});
  const nowMs=Date.now();
  if(assignment.available_from && nowMs<Date.parse(assignment.available_from)) throw Object.assign(new Error('This CodeArena assignment is not available yet'),{status:409});
  if(assignment.due_at && nowMs>Date.parse(assignment.due_at)) throw Object.assign(new Error('The CodeArena assignment deadline has passed'),{status:409});
  const maxAttempts=Number(assignment.max_attempts||0);
  if(enforceAttempts && maxAttempts>0) {
    const attempts=Number((await stmt('SELECT COUNT(*) c FROM submissions WHERE user_id=? AND problem_id=? AND lms_section_id=?').get(user.sub,problemId,assignment.section_id))?.c||0);
    if(attempts>=maxAttempts) throw Object.assign(new Error('Maximum submission attempts reached for this LMS assignment'),{status:429});
  }
  return assignment;
}


function resolveCorsOrigin(req) {
  const configured = String(process.env.CODEARENA_CORS_ORIGIN || '').trim();
  if (!configured || configured === '*') return configured || '*';
  const origins = configured.split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length <= 1) return origins[0] || '*';
  const reqOrigin = String(req?.headers?.origin || '').trim();
  return origins.includes(reqOrigin) ? reqOrigin : origins[0];
}
async function body(req){let s='';for await(const c of req)s+=c;if(s.length>2_000_000)throw Object.assign(new Error('Payload too large'),{status:413});return s?JSON.parse(s):{};}
function send(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Database-Backend':process.env.DATABASE_URL?(db.isNeon?'neon-postgresql':'postgresql'):'sqlite',...headers});res.end(JSON.stringify(data));}
function ok(res,data){send(res,200,data);} function fail(res,e){send(res,e.status||500,{error:e.message||'Server error'});}
async function logSystemError(e,req){try{await stmt('INSERT INTO system_errors VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),(e.status||500)>=500?'ERROR':'WARN','api',e.message||'Server error',e.stack||'',req.headers['x-request-id']||'',now(),0,null,null);}catch{}}

async function handle(req,res){
  const corsOrigin = resolveCorsOrigin(req);
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  if (corsOrigin !== '*') res.setHeader('Vary', 'Origin');
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Origin':corsOrigin,'Access-Control-Allow-Headers':'Content-Type, Authorization, X-User-Id, X-User-Role, X-User-Name, X-User-USN','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'});return res.end();}
  const u=new URL(req.url,`http://${req.headers.host}`);const p=u.pathname;
  try{
    if(!(await rateLimit(`${req.socket.remoteAddress||'unknown'}:${req.method}:${p}`,Number(process.env.CODEARENA_RATE_LIMIT||120),60000)))return send(res,429,{error:'Rate limit exceeded'});
    if(p==='/'&&req.method==='GET'){return ok(res,{ok:true,service:'codearena-api',database:process.env.DATABASE_URL?(db.isNeon?'neon-postgresql':'postgresql'):'sqlite',health:'/api/health',time:now()});}
    if(p==='/api/health'){const redis=await redisHealthy();const daemonUp=process.env.CODEARENA_DOCKER!=='0'?await dockerAvailable():false;let databaseConnected=false;let databaseError=null;try{await stmt('SELECT 1 AS ok').get();databaseConnected=true;}catch(err){databaseError=err?.message||'Database check failed';}return send(res,databaseConnected?200:503,{ok:databaseConnected,service:'codearena',queue:{pending:queue.pending.length,running:queue.running,redisPending:await redisQueueLength()},database:process.env.DATABASE_URL?(db.isNeon?'neon-postgresql':'postgresql'):'sqlite',databaseConnected,databaseError,docker:process.env.CODEARENA_DOCKER==='1'||daemonUp,dockerDaemon:daemonUp,production:PRODUCTION,redis,redisRequired:REQUIRE_REDIS,time:now()});}
    if(p==='/api/execute'&&req.method==='POST'){const b=await body(req);return await handleExecuteSubmit(req,res,b);}
    if(p.startsWith('/api/execute/')&&req.method==='GET'){const token=p.split('/')[3];return await handleExecutePoll(req,res,token);}
    if(p==='/api/auth/login'&&req.method==='POST'){const b=await body(req);const user=await stmt('SELECT * FROM users WHERE usn=? AND active=1').get(b.usn);if(!user||!verifyPassword(b.password,user.password_hash))throw Object.assign(new Error('Invalid credentials'),{status:401});const token=signToken({sub:user.id,name:user.name,role:user.role,usn:user.usn});await audit(user.id,'LOGIN','USER',user.id,{});return ok(res,{token,user:{id:user.id,name:user.name,role:user.role,usn:user.usn}});}
    if(p==='/api/auth/me'){const user=await auth(req);return ok(res,{user});}
    if(p==='/api/auth/portal-exchange'&&req.method==='POST'){
      const b=await body(req);
      const assertion=String(b.assertion||'');
      const claims=verifyToken(assertion,process.env.CODEARENA_SSO_JWT_SECRET||'');
      if(!claims || claims.iss!=='unisphere' || !claims.sub) throw Object.assign(new Error('Invalid UniSphere SSO assertion'),{status:401});
      const role=String(claims.role||'STUDENT').toUpperCase();
      const allowed=['SUPER_ADMIN','STUDENT','FACULTY','COORDINATOR','LAB_INSTRUCTOR'];
      if(!allowed.includes(role)) throw Object.assign(new Error('CodeArena role is not permitted'),{status:403});
      const externalId=String(claims.sub);let user=await stmt('SELECT id,name,role,usn FROM users WHERE external_id=? AND active=1').get(externalId);
      if(!user){
        const usn=String(claims.usn||claims.employeeId||externalId).slice(0,80);
        const id=`sso-${externalId.replace(/[^a-zA-Z0-9_-]/g,'_')}`;
        await stmt('INSERT INTO users(id,name,role,usn,password_hash,active,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)').run(id,String(claims.name||externalId).slice(0,160),role,usn,hashPassword(randomBytes(24).toString('hex')),1,now(),externalId);
        user=await stmt('SELECT id,name,role,usn FROM users WHERE id=?').get(id);
      }
      return ok(res,{token:signToken({sub:user.id,name:user.name,role:user.role,usn:user.usn,iss:'codearena'},8*60*60*1000),user});
    }


    // ----------------------------- LMS INTEGRATION -----------------------------
    if(p==='/api/lms/bootstrap'&&req.method==='GET'){
      const user=await auth(req);
      const terms=await stmt('SELECT * FROM academic_terms ORDER BY starts_at DESC').all();
      const courses=await stmt(`SELECT c.*,s.code subject_code,s.name subject_name,s.primary_language,s.faculty_name FROM lms_courses c LEFT JOIN subjects s ON s.id=c.subject_id WHERE c.active=1 ORDER BY c.course_code`).all();
      const sectionScope=LMS_MANAGER_ROLES.includes(user.role)?'1=1':user.role==='STUDENT'?'ls.status=\'ACTIVE\'':`EXISTS(SELECT 1 FROM lms_faculty_assignments fa0 WHERE fa0.section_id=ls.id AND fa0.user_id='${String(user.sub).replaceAll("'","''")}' AND fa0.active=1)`;
      const sections=await stmt(`SELECT ls.*,c.course_code,c.title course_title,t.code term_code,t.name term_name,
        (SELECT COUNT(*) FROM lms_enrollments e WHERE e.section_id=ls.id AND e.enrollment_status IN ('ENROLLED','COMPLETED')) enrollment_count
        FROM lms_sections ls JOIN lms_courses c ON c.id=ls.course_id JOIN academic_terms t ON t.id=ls.term_id WHERE ${sectionScope} ORDER BY t.starts_at DESC,c.course_code,ls.section_code`).all();
      const mySections=await stmt(`SELECT ls.*,c.course_code,c.title course_title,t.code term_code,t.name term_name,
        CASE WHEN e.id IS NOT NULL THEN 'ENROLLED' ELSE 'NOT_ENROLLED' END my_enrollment,
        CASE WHEN fa.id IS NOT NULL THEN 'TEACHING' ELSE NULL END teaching_role
        FROM lms_sections ls JOIN lms_courses c ON c.id=ls.course_id JOIN academic_terms t ON t.id=ls.term_id
        LEFT JOIN lms_enrollments e ON e.section_id=ls.id AND e.user_id=?
        LEFT JOIN lms_faculty_assignments fa ON fa.section_id=ls.id AND fa.user_id=? AND fa.active=1
        WHERE e.id IS NOT NULL OR fa.id IS NOT NULL ORDER BY t.starts_at DESC,c.course_code`).all(user.sub,user.sub);
      return ok(res,{user,terms,courses,sections,mySections});
    }
    if(p==='/api/lms/terms'&&req.method==='GET'){await auth(req);return ok(res,await stmt('SELECT * FROM academic_terms ORDER BY starts_at DESC').all());}
    if(p==='/api/lms/courses'&&req.method==='GET'){
      const user=await auth(req);const termId=u.searchParams.get('termId');
      const where=termId?'WHERE s.term_id=?':'';const args=termId?[termId]:[];
      const rows=await stmt(`SELECT c.*,s.id section_id,s.section_code,s.room,s.schedule_json,s.capacity,s.status section_status,t.code term_code,t.name term_name,
        (SELECT COUNT(*) FROM lms_enrollments e WHERE e.section_id=s.id AND e.enrollment_status IN ('ENROLLED','COMPLETED')) enrollment_count,
        CASE WHEN EXISTS(SELECT 1 FROM lms_enrollments e WHERE e.section_id=s.id AND e.user_id=? AND e.enrollment_status IN ('ENROLLED','COMPLETED')) THEN 1 ELSE 0 END enrolled,
        CASE WHEN EXISTS(SELECT 1 FROM lms_faculty_assignments fa WHERE fa.section_id=s.id AND fa.user_id=? AND fa.active=1) THEN 1 ELSE 0 END teaching
        FROM lms_courses c JOIN lms_sections s ON s.course_id=c.id JOIN academic_terms t ON t.id=s.term_id ${where} ORDER BY t.starts_at DESC,c.course_code,s.section_code`).all(user.sub,user.sub,...args);
      return ok(res,rows);
    }
    if(p==='/api/lms/courses'&&req.method==='POST'){
      const user=await auth(req,LMS_MANAGER_ROLES);const b=await body(req);if(!b.courseCode||!b.title)throw Object.assign(new Error('courseCode and title are required'),{status:400});
      const id=b.id||randomUUID();await stmt('INSERT INTO lms_courses(id,course_code,title,description,credits,subject_id,department,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,b.courseCode,b.title,b.description||'',Number(b.credits||3),b.subjectId||null,b.department||'',1,now(),now());await lmsAudit(user,null,'COURSE_CREATED',id,b);return ok(res,{id});
    }
    if(p.match(/^\/api\/lms\/courses\/[^/]+\/sections$/)&&req.method==='POST'){
      const user=await auth(req,LMS_MANAGER_ROLES);const courseId=p.split('/')[4];const b=await body(req);if(!(await stmt('SELECT 1 FROM lms_courses WHERE id=?').get(courseId)))throw Object.assign(new Error('Course not found'),{status:404});
      const id=b.id||randomUUID();await stmt('INSERT INTO lms_sections(id,course_id,term_id,section_code,room,schedule_json,capacity,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,courseId,b.termId,b.sectionCode||'A',b.room||'CodeArena Lab',JSON.stringify(b.schedule||{}),Number(b.capacity||60),b.status||'ACTIVE',now());await lmsAudit(user,id,'SECTION_CREATED',id,b);return ok(res,{id});
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+$/)&&req.method==='GET'){
      const user=await auth(req);const sectionId=p.split('/')[4];const teacher=(await lmsCanTeach(user,sectionId))||LMS_MANAGER_ROLES.includes(user.role);const section=await lmsAssertSection(user,sectionId,teacher);
      const roster=teacher?await stmt(`SELECT e.id enrollment_id,e.enrollment_status,e.enrolled_at,u.id user_id,u.name,u.role,u.usn FROM lms_enrollments e JOIN users u ON u.id=e.user_id WHERE e.section_id=? ORDER BY u.name`).all(sectionId):[];
      const faculty=await stmt(`SELECT fa.id,u.id user_id,u.name,u.role,u.usn,fa.assignment_role,fa.assigned_at FROM lms_faculty_assignments fa JOIN users u ON u.id=fa.user_id WHERE fa.section_id=? AND fa.active=1`).all(sectionId);
      const problems=await stmt(`SELECT cp.*,p.title,p.difficulty,p.points,p.category FROM lms_course_problems cp JOIN problems p ON p.id=cp.problem_id WHERE cp.section_id=? ORDER BY cp.created_at DESC`).all(sectionId);
      const modules=await stmt('SELECT * FROM lms_learning_modules WHERE section_id=? AND published=1 ORDER BY position').all(sectionId);
      const gradeRows=await stmt(`SELECT g.*,u.name,u.usn FROM gradebook g JOIN lms_enrollments e ON e.user_id=g.user_id AND e.section_id=? JOIN users u ON u.id=g.user_id WHERE g.subject_code=? ORDER BY u.name`).all(sectionId,section.course_code);
      return ok(res,{section,teacher,roster,faculty,problems,modules,gradebook:gradeRows});
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+\/enroll$/)&&req.method==='POST'){
      const user=await auth(req);const sectionId=p.split('/')[4];const manager=LMS_MANAGER_ROLES.includes(user.role);const teacher=await lmsCanTeach(user,sectionId);const b=await body(req);let targetId=user.sub;
      if((manager||teacher)&&b.userId){targetId=b.userId;}else if((manager||teacher)&&b.usn){const target=await stmt('SELECT id FROM users WHERE usn=? OR external_id=?').get(b.usn,b.usn);if(!target)throw Object.assign(new Error('Student not found'),{status:404});targetId=target.id;}else if(user.role!=='STUDENT')throw Object.assign(new Error('Student enrollment requires userId or usn'),{status:400});
      const section=await lmsSection(sectionId);if(!section)throw Object.assign(new Error('Section not found'),{status:404});const count=Number((await stmt("SELECT COUNT(*) c FROM lms_enrollments WHERE section_id=? AND enrollment_status IN ('ENROLLED','COMPLETED')").get(sectionId)).c);if(count>=section.capacity&&!(await stmt("SELECT 1 FROM lms_enrollments WHERE section_id=? AND user_id=?").get(sectionId,targetId)))throw Object.assign(new Error('Section capacity reached'),{status:409});
      const id=randomUUID();await stmt('INSERT OR IGNORE INTO lms_enrollments(id,section_id,user_id,enrollment_status,enrolled_at) VALUES(?,?,?,?,?)').run(id,sectionId,targetId,b.status||'ENROLLED',now());await lmsAudit(user,sectionId,'ENROLLMENT_CREATED',targetId,{targetId});return ok(res,{ok:true,sectionId,userId:targetId});
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+\/faculty$/)&&req.method==='POST'){
      const user=await auth(req,LMS_MANAGER_ROLES);const sectionId=p.split('/')[4];if(!(await lmsSection(sectionId)))throw Object.assign(new Error('Section not found'),{status:404});const b=await body(req);const target=await stmt('SELECT id FROM users WHERE (id=? OR external_id=? OR usn=?) AND role IN (\'FACULTY\',\'LAB_INSTRUCTOR\',\'COORDINATOR\')').get(b.userId||'',b.userId||'',b.usn||'');if(!target)throw Object.assign(new Error('Faculty/instructor not found'),{status:404});const id=randomUUID();await stmt('INSERT OR IGNORE INTO lms_faculty_assignments(id,section_id,user_id,assignment_role,assigned_at,active) VALUES(?,?,?,?,?,?)').run(id,sectionId,target.id,b.assignmentRole||'FACULTY',now(),1);await lmsAudit(user,sectionId,'FACULTY_ASSIGNED',target.id,b);return ok(res,{ok:true,id,userId:target.id});
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+\/problems$/)&&req.method==='GET'){
      const user=await auth(req);const sectionId=p.split('/')[4];await lmsAssertSection(user,sectionId,false);return ok(res,await stmt(`SELECT cp.*,p.title,p.difficulty,p.points,p.category,p.statement,p.starter_codes FROM lms_course_problems cp JOIN problems p ON p.id=cp.problem_id WHERE cp.section_id=? AND cp.published=1 ORDER BY cp.created_at DESC`).all(sectionId));
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+\/problems$/)&&req.method==='POST'){
      const user=await auth(req);const sectionId=p.split('/')[4];await lmsAssertSection(user,sectionId,true);const b=await body(req);if(!(await stmt('SELECT 1 FROM problems WHERE id=? AND published=1').get(b.problemId)))throw Object.assign(new Error('Published CodeArena problem not found'),{status:404});const id=randomUUID();await stmt('INSERT OR IGNORE INTO lms_course_problems(id,section_id,problem_id,assessment_type,available_from,due_at,required,max_attempts,weight,published,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,sectionId,b.problemId,b.assessmentType||'PRACTICE',b.availableFrom||null,b.dueAt||null,b.required?1:0,Number(b.maxAttempts||0),Number(b.weight||1),1,user.sub,now());await lmsAudit(user,sectionId,'PROBLEM_ASSIGNED',b.problemId,b);return ok(res,{id});
    }
    if(p.match(/^\/api\/lms\/sections\/[^/]+\/modules$/)&&req.method==='POST'){
      const user=await auth(req);const sectionId=p.split('/')[4];await lmsAssertSection(user,sectionId,true);const b=await body(req);const id=randomUUID();await stmt('INSERT INTO lms_learning_modules(id,section_id,title,topic,position,required_minutes,published,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id,sectionId,b.title,b.topic||'',Number(b.position||1),Number(b.requiredMinutes||0),b.published===false?0:1,now());await lmsAudit(user,sectionId,'MODULE_CREATED',id,b);return ok(res,{id});
    }
    if(p.match(/^\/api\/lms\/modules\/[^/]+\/progress$/)&&req.method==='POST'){
      const user=await auth(req);const moduleId=p.split('/')[4];const mod=await stmt('SELECT * FROM lms_learning_modules WHERE id=?').get(moduleId);if(!mod)throw Object.assign(new Error('Learning module not found'),{status:404});await lmsAssertSection(user,mod.section_id,false);const b=await body(req);const done=Math.max(0,Number(b.completedMinutes||0));const status=done>=Number(mod.required_minutes||0)?'COMPLETED':done>0?'IN_PROGRESS':'NOT_STARTED';const existingProgress=await stmt('SELECT id FROM lms_module_progress WHERE module_id=? AND user_id=?').get(moduleId,user.sub);if(existingProgress)await stmt('UPDATE lms_module_progress SET completed_minutes=?,status=?,completed_at=?,updated_at=? WHERE id=?').run(done,status,status==='COMPLETED'?now():null,now(),existingProgress.id);else await stmt('INSERT INTO lms_module_progress(id,module_id,user_id,completed_minutes,status,completed_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(randomUUID(),moduleId,user.sub,done,status,status==='COMPLETED'?now():null,now());await stmt('INSERT INTO learning_events VALUES(?,?,?,?,?,?,?)').run(randomUUID(),user.sub,(await lmsSection(mod.section_id)).course_code,'LMS_MODULE',done,JSON.stringify({moduleId,status}),now());return ok(res,{status,completedMinutes:done});
    }
    if(p==='/api/lms/dashboard'&&req.method==='GET'){
      const user=await auth(req);const teaching=LMS_TEACHING_ROLES.includes(user.role)||LMS_MANAGER_ROLES.includes(user.role);
      const enrollments=await stmt(`SELECT e.section_id,e.enrollment_status,c.course_code,c.title course_title,t.code term_code,ls.section_code FROM lms_enrollments e JOIN lms_sections ls ON ls.id=e.section_id JOIN lms_courses c ON c.id=ls.course_id JOIN academic_terms t ON t.id=ls.term_id WHERE e.user_id=? ORDER BY t.starts_at DESC`).all(user.sub);
      const teachingSections=teaching?await stmt(`SELECT ls.id section_id,c.course_code,c.title course_title,t.code term_code,ls.section_code,(SELECT COUNT(*) FROM lms_enrollments e WHERE e.section_id=ls.id AND e.enrollment_status IN ('ENROLLED','COMPLETED')) enrollment_count FROM lms_sections ls JOIN lms_courses c ON c.id=ls.course_id JOIN academic_terms t ON t.id=ls.term_id WHERE ?=1 AND (EXISTS(SELECT 1 FROM lms_faculty_assignments fa WHERE fa.section_id=ls.id AND fa.user_id=? AND fa.active=1) OR ?=1) ORDER BY t.starts_at DESC,c.course_code`).all(LMS_MANAGER_ROLES.includes(user.role)?1:0,user.sub,LMS_MANAGER_ROLES.includes(user.role)?1:0):[];
      const subjectCodes=[...new Set(enrollments.map(x=>x.course_code))];const learning=subjectCodes.length?await stmt(`SELECT subject_code,COALESCE(SUM(minutes),0) minutes,COUNT(*) events FROM learning_events WHERE user_id=? AND subject_code IN (${subjectCodes.map(()=>'?').join(',')}) GROUP BY subject_code`).all(user.sub,...subjectCodes):[];
      return ok(res,{enrollments,teachingSections,learning});
    }
    
    // ===================== SMART LMS & PROCTORED ASSESSMENT ROUTES =====================

    // GET /api/lms/smart-courses - Courses table for Smart LMS Assessment Studio
    if(p==='/api/lms/smart-courses'&&req.method==='GET'){
      const user=await auth(req);
      const courses=await lmsSmartHandlers.getSmartCourses(user);
      return ok(res,courses);
    }

    // GET /api/lms/courses/:course_id/assessments - Published assessments for a course
    if(p.match(/^\/api\/lms\/courses\/[^/]+\/assessments$/)&&req.method==='GET'){
      const user=await auth(req);const courseId=p.split('/')[4];
      const assessments=await lmsSmartHandlers.getCourseAssessments(user,courseId);
      return ok(res,assessments);
    }

    // GET /api/lms/assessments/attempt/:attempt_id - Load attempt state for Proctored IDE
    if(p.match(/^\/api\/lms\/assessments\/attempt\/[^/]+$/)&&req.method==='GET'){
      const user=await auth(req);const attemptId=p.split('/')[5];
      const attempt=await lmsSmartHandlers.getAttempt(user,attemptId);
      return ok(res,attempt);
    }

    // GET /api/lms/student/assessments - All published assessments across enrolled courses
    if(p==='/api/lms/student/assessments'&&req.method==='GET'){
      const user=await auth(req);
      const list=await lmsSmartHandlers.getStudentAssessments(user);
      return ok(res,list);
    }

    // GET /api/lms/student/grades - Student Smart LMS gradebook records
    if(p==='/api/lms/student/grades'&&req.method==='GET'){
      const user=await auth(req);
      const grades=await lmsSmartHandlers.getStudentGrades(user);
      return ok(res,grades);
    }
    
    // POST /api/lms/courses/:course_id/enroll - Student course enrollment
    if(p.match(/^\/api\/lms\/courses\/[^/]+\/enroll$/)&&req.method==='POST'){
      const user=await auth(req);const courseId=p.split('/')[4];
      const result=await lmsSmartHandlers.enrollInCourse(user,courseId);
      return ok(res,result);
    }
    
    // GET /api/lms/student/courses - Student course dashboard
    if(p==='/api/lms/student/courses'&&req.method==='GET'){
      const user=await auth(req);
      const courses=await lmsSmartHandlers.getStudentCourses(user);
      return ok(res,courses);
    }
    
    // GET /api/lms/assessments - Faculty list of all assessments with test cases
    if(p==='/api/lms/assessments'&&req.method==='GET'){
      const user=await auth(req);
      const list=await lmsSmartHandlers.getAllAssessments(user);
      return ok(res,list);
    }

    // POST /api/lms/assessments/:assessment_id/evaluate - Faculty sandbox evaluation against assessment test cases
    if(p.match(/^\/api\/lms\/assessments\/[^/]+\/evaluate$/)&&req.method==='POST'){
      const user=await auth(req);const assessmentId=p.split('/')[4];const b=await body(req);
      const result=await lmsSmartHandlers.evaluateAssessment(user,assessmentId,b,process.env.CODEARENA_DOCKER==='1',RUN_ROOT);
      return ok(res,result);
    }

    // POST /api/lms/assessments - Manual assessment creation
    if(p==='/api/lms/assessments'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);
      const result=await lmsSmartHandlers.createAssessment(user,b);
      if(result?.is_published){
        await notifyStudentUsers(
          'New CodeArena Exam Scheduled',
          `${result.course_code || 'LAB'}: ${result.title} (${Number(b.duration_minutes || 60)} mins) is now open.`,
          'WARNING',
          { targetRoute: 'codearena:exam' }
        );
      }
      return ok(res,result);
    }
    
    // POST /api/lms/assessments/generate-ai - AI topic-wise problem generation
    if(p==='/api/lms/assessments/generate-ai'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);
      const result=await lmsSmartHandlers.generateAIAssessment(user,b);
      return ok(res,result);
    }

    // POST /api/lms/assessments/extract-document - AI framing extractor for uploaded PDF/DOCX question files
    if(p==='/api/lms/assessments/extract-document'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);
      const result=await courseHandlers.extractQuestionsFromDocument(user,b);
      return ok(res,result);
    }

    // GET /api/lms/course-syllabi - Subject syllabus outlines
    if(p==='/api/lms/course-syllabi'&&req.method==='GET'){
      await auth(req);
      const courseId=u.searchParams.get('course_id')||null;
      return ok(res,await courseHandlers.getCourseSyllabi(courseId));
    }

    // PUT /api/lms/course-syllabi/:course_id - Edit/Add syllabus outline modules
    if(p.match(/^\/api\/lms\/course-syllabi\/[^/]+$/)&&req.method==='PUT'){
      const user=await auth(req);const courseId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req);
      return ok(res,await courseHandlers.upsertCourseSyllabus(user,courseId,b));
    }

    // GET /api/lms/course-notes - Course notes & lab manuals repository
    if(p==='/api/lms/course-notes'&&req.method==='GET'){
      await auth(req);
      return ok(res,await courseHandlers.getCourseNotes({courseId:u.searchParams.get('course_id'),subjectCode:u.searchParams.get('subject_code')}));
    }

    // POST /api/lms/course-notes - Upload & index a course note into R2 manifest + DB
    if(p==='/api/lms/course-notes'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);
      const created=await courseHandlers.createCourseNote(user,b);
      await notifyStudentUsers(
        'New Course Notes Uploaded',
        `${created.subject_code}: ${created.title} (${created.category}) — ${created.unit_topic}`,
        'INFO',
        { targetRoute: 'codearena:practice' }
      );
      return ok(res,created);
    }

    // DELETE /api/lms/course-notes/:note_id - Delete course note
    if(p.match(/^\/api\/lms\/course-notes\/[^/]+$/)&&req.method==='DELETE'){
      const user=await auth(req);const noteId=decodeURIComponent(p.split('/')[4]||'');
      return ok(res,await courseHandlers.deleteCourseNote(user,noteId));
    }

    // GET /api/lms/class-assignments - Class assessments & student submissions
    if(p==='/api/lms/class-assignments'&&req.method==='GET'){
      const user=await auth(req);
      return ok(res,await courseHandlers.getClassAssignments(user));
    }

    // POST /api/lms/class-assignments - Faculty create class assessment
    if(p==='/api/lms/class-assignments'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);
      const created=await courseHandlers.createClassAssignment(user,b);
      await notifyStudentUsers(
        'New Class Assignment Published',
        `${created.subject_code}: ${created.title} (Max ${created.max_marks || 50} marks)`,
        'INFO',
        { targetRoute: 'codearena:practice' }
      );
      return ok(res,created);
    }

    // POST /api/lms/class-assignments/:id/submit - Student submit class assignment
    if(p.match(/^\/api\/lms\/class-assignments\/[^/]+\/submit$/)&&req.method==='POST'){
      const user=await auth(req);const assignmentId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req);
      const result=await courseHandlers.submitClassAssignment(user,assignmentId,b);
      const asgn=await stmt('SELECT title,subject_code FROM class_assignments WHERE id=?').get(assignmentId).catch(()=>null);
      await notifyFacultyUsers(
        'Class Assignment Submission Received',
        `${user.name || 'Student'} (${user.usn || user.sub}) submitted ${asgn ? `${asgn.subject_code}: ${asgn.title}` : 'class assignment'}.`,
        'SUCCESS',
        { targetRoute: 'codearena:course-assignments' }
      );
      return ok(res,result);
    }
    
    // POST /api/lms/assessments/:assessment_id/start - Start/resume assessment & sync lab station
    if(p.match(/^\/api\/lms\/assessments\/[^/]+\/start$/)&&req.method==='POST'){
      const user=await auth(req);const assessmentId=p.split('/')[4];const b=await body(req).catch(()=>({}));
      const result=await lmsSmartHandlers.startAssessment(user,assessmentId,b,async (sync)=>{
        const st=sync.stationId && /^PC-\d+$/i.test(sync.stationId)?await stmt('SELECT * FROM stations WHERE id=?').get(sync.stationId):null;
        if(st){
          await stmt("UPDATE stations SET status='RUNNING_SANDBOX',student_usn=?,student_name=?,subject_code=?,language=?,current_problem_title=?,assigned_set_index=?,session_minutes=CASE WHEN session_minutes>0 THEN session_minutes ELSE 1 END,active_minutes=CASE WHEN active_minutes>0 THEN active_minutes ELSE 1 END,last_heartbeat=? WHERE id=?").run(
            sync.studentUsn,sync.studentName,sync.subjectCode,sync.language,sync.problemTitle,sync.assignedSetIndex||1,now(),sync.stationId
          );
          const updated=await stmt('SELECT * FROM stations WHERE id=?').get(sync.stationId);
          if(updated)broadcastStationHeartbeat(updated);
        }else{
          const sid=`EXAM:${user.sub}:${assessmentId}`;
          activeBrowserSessions.set(sid,{
            sessionId:sid,
            stationId:'Remote',
            studentId:user.sub,
            studentUsn:sync.studentUsn||user.usn||user.sub,
            studentName:sync.studentName||user.name||'Student',
            subjectCode:sync.subjectCode||'EXAM',
            language:sync.language||'python',
            currentProblemTitle:sync.problemTitle||'Remote Assessment',
            assignedSetIndex:sync.assignedSetIndex||1,
            mode:'EXAM',
            startedAt:now(),
            lastHeartbeat:now(),
            activeSeconds:0,
            liveCode:'',
          });
        }
        void broadcastActiveSessionsSnapshot();
      });
      if(!notifiedSessionStarts.has(`EXAM:${user.sub}:${assessmentId}`)){
        notifiedSessionStarts.add(`EXAM:${user.sub}:${assessmentId}`);
        await notifyFacultyUsers(
          'Student Exam Started',
          `${user.name || 'Student'} (${result.reg_no || user.usn || user.sub}) started ${result.assessment?.title || 'CodeArena Exam'} (${result.assessment_mode || b.assessment_mode || 'LAB'}).`,
          'INFO',
          { targetRoute: 'codearena:time-analysis' }
        );
      }
      return ok(res,result);
    }
    
    // POST /api/lms/attempts/:attempt_id/terminate - Zero-tolerance termination
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/terminate$/)&&req.method==='POST'){
      const attemptId=p.split('/')[4];const b=await body(req);
      const attemptRow=await stmt('SELECT * FROM student_attempts WHERE id=?').get(attemptId).catch(()=>null);
      const result=await lmsSmartHandlers.terminateAttempt(attemptId,b,(evt)=>{
        broadcastTelemetryEvent('PROCTOR_VIOLATION',evt);
      });
      if(attemptRow){
        if(attemptRow.system_no && /^PC-\d+$/i.test(attemptRow.system_no)){
          await stmt("UPDATE stations SET status='OPERATIONAL',student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL,last_heartbeat=? WHERE id=?").run(now(),attemptRow.system_no);
          const updated=await stmt('SELECT * FROM stations WHERE id=?').get(attemptRow.system_no);
          if(updated)broadcastStationHeartbeat(updated);
        }
        activeBrowserSessions.delete(`EXAM:${attemptRow.student_id}:${attemptRow.assessment_id}`);
        void broadcastActiveSessionsSnapshot();
      }
      const studentLabel = attemptRow?.reg_no || result?.reg_no || attemptRow?.student_id || 'Student';
      await notifyFacultyUsers(
        'Proctor Alert: Exam Terminated',
        `Exam terminated for ${studentLabel} — ${b.violation_reason || b.event_type || 'Security Violation'}`,
        'ERROR',
        { targetRoute: 'codearena:exam' }
      );
      return ok(res,result);
    }
    
    // POST /api/lms/attempts/:attempt_id/autosave - Auto-save current code without submitting
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/autosave$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=p.split('/')[4];const b=await body(req);
      const attempt=await stmt('SELECT * FROM student_attempts WHERE id=? AND student_id=?').get(attemptId,user.sub);
      if(!attempt)throw Object.assign(new Error('Attempt not found'),{status:404});
      if(b.remaining_seconds!==undefined&&Number.isFinite(Number(b.remaining_seconds))){
        await stmt('UPDATE student_attempts SET current_code=?,remaining_seconds=?,updated_at=? WHERE id=?').run(b.current_code||'',Math.max(0,Math.round(Number(b.remaining_seconds))),now(),attemptId);
      }else{
        await stmt('UPDATE student_attempts SET current_code=?,updated_at=? WHERE id=?').run(b.current_code||'',now(),attemptId);
      }
      return ok(res,{ok:true});
    }
    
    // POST /api/lms/attempts/:attempt_id/appeal - Student emergency appeal
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/appeal$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=p.split('/')[4];const b=await body(req);
      const result=await lmsSmartHandlers.submitAppeal(user,attemptId,b.appeal_reason,b);
      await notifyFacultyUsers(
        'Proctor Appeal Submitted',
        `${user.name || 'Student'} (${b.reg_no || b.usn || user.usn || user.sub}) submitted a justification for ${b.assessment_title || 'terminated exam'}.`,
        'WARNING',
        { targetRoute: 'codearena:exam' }
      );
      return ok(res,result);
    }
    
    // POST /api/lms/attempts/:attempt_id/resume - Faculty emergency resume
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/resume$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=p.split('/')[4];const b=await body(req);
      const result=await lmsSmartHandlers.resumeAttempt(user,attemptId,b.faculty_resume_note);
      broadcastTelemetryEvent('PROCTOR_RESUME',{attemptId});
      return ok(res,result);
    }

    // POST /api/lms/attempts/:attempt_id/confirm-termination - Faculty confirm permanent termination
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/confirm-termination$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=p.split('/')[4];const b=await body(req).catch(()=>({}));
      const result=await lmsSmartHandlers.confirmTermination(user,attemptId,b.reason);
      return ok(res,result);
    }
    
    // POST /api/lms\/attempts\/:attempt_id\/submit - Submit and auto-grade
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/submit$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=p.split('/')[4];const b=await body(req);
      const attemptRow=await stmt('SELECT * FROM student_attempts WHERE id=?').get(attemptId).catch(()=>null);
      const result=await lmsSmartHandlers.submitAttempt(user,attemptId,process.env.CODEARENA_DOCKER==='1',RUN_ROOT,b.current_code,async (done)=>{
        const st=done.stationId && /^PC-\d+$/i.test(done.stationId)?await stmt('SELECT * FROM stations WHERE id=?').get(done.stationId):null;
        if(st){
          await stmt("UPDATE stations SET status='OPERATIONAL',student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL,total_submissions=COALESCE(total_submissions,0)+1,accepted_submissions=COALESCE(accepted_submissions,0)+?,last_heartbeat=? WHERE id=?").run(
            done.totalCases>0&&done.passedCases===done.totalCases?1:0,now(),done.stationId
          );
          const updated=await stmt('SELECT * FROM stations WHERE id=?').get(done.stationId);
          if(updated)broadcastStationHeartbeat(updated);
        }
        if(attemptRow){
          activeBrowserSessions.delete(`EXAM:${attemptRow.student_id}:${attemptRow.assessment_id}`);
        }
        void broadcastActiveSessionsSnapshot();
      });
      await notifyFacultyUsers(
        'Assessment Submission Evaluated',
        `${result.student_name || user.name} (${result.reg_no || user.usn || user.sub}) submitted ${result.course_code}: ${result.assessment_title} (${result.final_marks}/${result.total_marks}).`,
        'SUCCESS',
        { targetRoute: 'codearena:time-analysis' }
      );
      return ok(res,result);
    }
    
    // POST /api/lms/grades/:grade_id/dispute - Student re-evaluation request
    if(p.match(/^\/api\/lms\/grades\/[^/]+\/dispute$/)&&req.method==='POST'){
      const user=await auth(req);const gradeId=p.split('/')[4];const b=await body(req);
      const result=await lmsSmartHandlers.disputeGrade(user,gradeId,b.student_dispute_note);
      return ok(res,result);
    }
    
    // PATCH /api/lms/grades/:grade_id/override - Faculty mark override
    if(p.match(/^\/api\/lms\/grades\/[^/]+\/override$/)&&req.method==='PATCH'){
      const user=await auth(req);const gradeId=p.split('/')[4];const b=await body(req);
      const result=await lmsSmartHandlers.overrideGrade(user,gradeId,b);
      return ok(res,result);
    }
    
    // POST /api/lms/assessments/:assessment_id/remote-request - Student requests remote exam permission
    if(p.match(/^\/api\/lms\/assessments\/[^/]+\/remote-request$/)&&req.method==='POST'){
      const user=await auth(req);const assessmentId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req).catch(()=>({}));
      const createdReq=await lmsSmartHandlers.requestRemoteAssessment(user,assessmentId,b);
      const assess=await stmt('SELECT title FROM assessments WHERE id=?').get(assessmentId).catch(()=>null);
      await notifyFacultyUsers(
        'Remote Exam Request',
        `${createdReq.student_name || user.name} (${createdReq.usn || user.usn || user.sub}) requested remote access for ${assess?.title || 'Lab Assessment'}.`,
        'WARNING',
        { targetRoute: 'codearena:exam' }
      );
      return ok(res,createdReq);
    }

    // GET /api/lms/assessments/:assessment_id/remote-request - Poll remote request status
    if(p.match(/^\/api\/lms\/assessments\/[^/]+\/remote-request$/)&&req.method==='GET'){
      const user=await auth(req);const assessmentId=decodeURIComponent(p.split('/')[4]||'');
      return ok(res,await lmsSmartHandlers.getStudentRemoteRequest(user,assessmentId));
    }

    // POST /api/lms/remote-requests/:request_id/approve - Faculty approve remote access
    if(p.match(/^\/api\/lms\/remote-requests\/[^/]+\/approve$/)&&req.method==='POST'){
      const user=await auth(req);const requestId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req).catch(()=>({}));
      const approvedReq=await lmsSmartHandlers.approveRemoteRequest(user,requestId,b);
      const assess=approvedReq?.assessment_id?await stmt('SELECT title FROM assessments WHERE id=?').get(approvedReq.assessment_id).catch(()=>null):null;
      if(approvedReq?.student_id){
        await notify(
          approvedReq.student_id,
          'Remote Assessment Approved',
          `You can now launch ${assess?.title || 'your AI-proctored remote assessment'}.`,
          'SUCCESS',
          { targetRoute: 'codearena:exam', roleScope: 'STUDENT' }
        );
      }
      return ok(res,approvedReq);
    }

    // POST /api/lms/remote-requests/:request_id/reject - Faculty reject remote access
    if(p.match(/^\/api\/lms\/remote-requests\/[^/]+\/reject$/)&&req.method==='POST'){
      const user=await auth(req);const requestId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req).catch(()=>({}));
      const rejectedReq=await lmsSmartHandlers.rejectRemoteRequest(user,requestId,b);
      const assess=rejectedReq?.assessment_id?await stmt('SELECT title FROM assessments WHERE id=?').get(rejectedReq.assessment_id).catch(()=>null):null;
      if(rejectedReq?.student_id){
        await notify(
          rejectedReq.student_id,
          'Remote Assessment Declined',
          `${assess?.title || 'Remote assessment'} request was declined — ${rejectedReq.reviewer_note || 'report to physical lab'}.`,
          'ERROR',
          { targetRoute: 'codearena:exam', roleScope: 'STUDENT' }
        );
      }
      return ok(res,rejectedReq);
    }

    // POST /api/lms/attempts/:attempt_id/proctor-event - Log AI proctoring event/warning
    if(p.match(/^\/api\/lms\/attempts\/[^/]+\/proctor-event$/)&&req.method==='POST'){
      const user=await auth(req);const attemptId=decodeURIComponent(p.split('/')[4]||'');const b=await body(req).catch(()=>({}));
      return ok(res,await lmsSmartHandlers.logProctorEvent(user,attemptId,b));
    }

    // GET /api/lms/faculty/proctor-queue - Faculty proctor & grade dispute dashboard
    if(p==='/api/lms/faculty/proctor-queue'&&req.method==='GET'){
      const user=await auth(req);
      const result=await lmsSmartHandlers.getProctorQueue(user);
      return ok(res,result);
    }
    
    // =================== END SMART LMS ROUTES ===================
    
    if(p==='/api/codearena/subjects')return ok(res,await stmt('SELECT id,code,name,school,primary_language as "primaryLanguage",faculty_name as "facultyName",description,requires_coding as "requiresCoding" FROM subjects').all());
    if(p==='/api/codearena/problems'&&req.method==='GET'){
      const user=await auth(req);
      const subjectId=u.searchParams.get('subjectId');
      const privileged=['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR'].includes(user.role);
      let rows;
      if(privileged) {
        rows=subjectId
          ? await stmt('SELECT * FROM problems WHERE subject_id=? AND published=1 ORDER BY title').all(subjectId)
          : await stmt('SELECT * FROM problems WHERE published=1 ORDER BY title').all();
      } else {
        rows=await stmt(`SELECT DISTINCT p.* FROM problems p
          JOIN lms_course_problems cp ON cp.problem_id=p.id AND cp.published=1
          JOIN lms_sections ls ON ls.id=cp.section_id
          JOIN lms_courses c ON c.id=ls.course_id
          JOIN lms_enrollments e ON e.section_id=ls.id
          WHERE p.published=1 AND e.user_id=? AND e.enrollment_status IN ('ENROLLED','COMPLETED')
          ${subjectId ? 'AND p.subject_id=?' : ''}
          ORDER BY p.title`).all(...(subjectId ? [user.sub,subjectId] : [user.sub]));
      }
      return ok(res,await Promise.all(rows.map(async r=>({...r,starterCodes:safeJson(r.starter_codes),testCases:await stmt(privileged
        ? 'SELECT id,test_case_number as "testCaseNumber",input,expected_output as "expectedOutput",is_hidden as "isHidden",weight FROM test_cases WHERE problem_id=? ORDER BY test_case_number'
        : 'SELECT id,test_case_number as "testCaseNumber",is_hidden as "isHidden",weight FROM test_cases WHERE problem_id=? ORDER BY test_case_number').all(r.id)}))));
    }
    if(p==='/api/codearena/problems'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);const id=randomUUID();await stmt('INSERT INTO problems(id,subject_id,title,difficulty,category,points,time_limit_ms,memory_limit_mb,statement,sample_input,sample_output,starter_codes,published,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,b.subjectId,b.title,b.difficulty||'EASY',b.category||'General',b.points||100,b.timeLimitMs||2000,b.memoryLimitMb||256,b.statement,b.sampleInput||'',b.sampleOutput||'',JSON.stringify(b.starterCodes||{}),b.published===false?0:1,user.sub,now(),now());
      for(const [index,t] of (Array.isArray(b.testCases)?b.testCases:[]).entries()){const input=String(t.input??'');const expectedOutput=String(t.expectedOutput??t.expected_output??'');if(!expectedOutput && !t.allowEmptyExpected)throw Object.assign(new Error(`Test case ${index+1} expectedOutput is required`),{status:400});await stmt('INSERT INTO test_cases(id,problem_id,test_case_number,input,expected_output,is_hidden,weight) VALUES(?,?,?,?,?,?,?)').run(randomUUID(),id,index+1,input,expectedOutput,t.isHidden||t.is_hidden?1:0,Number(t.weight||1));}
      await audit(user.sub,'CREATE','PROBLEM',id,{...b,testCasesCount:Array.isArray(b.testCases)?b.testCases.length:0});return ok(res,{id});}
    if((p==='/api/codearena/run'||p==='/api/codearena/execute')&&req.method==='POST'){const user=await auth(req);const b=await body(req);const language=b.language||b.language_id;const sourceCode=b.sourceCode??b.source_code??'';const stdin=b.customInput??b.stdin??'';const r=await dockerExecute(language,sourceCode,stdin,{time:Number(b.timeLimitMs||10000),memory:Number(b.memoryLimitMb||256)});await audit(user.sub,'RUN','CODE',null,{language,endpoint:p,executionMode:r.executionMode||'fallback'});return ok(res,{stdout:r.stdout,stderr:r.stderr,exitCode:r.status==='SUCCESS'?0:(r.exitCode||1),timeMs:r.timeMs,memoryMb:r.memoryMb,status:r.status,executionMode:r.executionMode||'fallback',executionLabel:r.executionLabel||'Server Mock Fallback',fallbackReason:r.fallbackReason||null,image:r.image||null});}
    if(p==='/api/codearena/evaluate'&&req.method==='POST'){
      const user=await auth(req);
      const b=await body(req);
      const prob=await stmt('SELECT * FROM problems WHERE id=?').get(b.problemId);
      if(!prob)throw Object.assign(new Error('Problem not found'),{status:404});
      if(user.role==='STUDENT') await studentAssignment(user,b.problemId,b.sectionId||null,false);
      const privileged=['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR'].includes(user.role);
      const tests=await stmt('SELECT * FROM test_cases WHERE problem_id=? ORDER BY test_case_number').all(prob.id);
      const results=[];
      for(const t of tests){
        const r=await dockerExecute(b.language,b.sourceCode,t.input,{time:prob.time_limit_ms,memory:prob.memory_limit_mb});
        const passed=r.status==='SUCCESS'&&(norm(r.stdout)===norm(t.expected_output)||normTokens(r.stdout)===normTokens(t.expected_output));
        const verdict=r.status==='SUCCESS'?(passed?'ACCEPTED':'WRONG_ANSWER'):(r.status||'RUNTIME_ERROR');
        const status=r.status==='SUCCESS'?(passed?'PASSED':'WRONG_ANSWER'):(r.status||'RUNTIME_ERROR');
        const durationMs=Number(r.timeMs??0);
        const memoryMb=Number(r.memoryMb??0);
        const memoryKb=Math.round(memoryMb*1024);
        const item={
          id:t.id,
          testCaseId:t.id,
          testCaseNumber:Number(t.test_case_number||1),
          status,
          verdict,
          passed:Boolean(passed),
          timeMs:durationMs,
          executionTimeMs:durationMs,
          durationMs,
          executionTime:durationMs,
          time:durationMs,
          memoryMb,
          memoryKb,
          isHidden:Boolean(t.is_hidden),
          stderr:r.stderr||''
        };
        if(!t.is_hidden||privileged){
          item.input=t.input;
          item.actualOutput=r.stdout??'';
          item.expectedOutput=t.expected_output??'';
        }else{
          item.actualOutput=passed?'Hidden (Passed)':'Hidden';
          item.expectedOutput='Hidden';
        }
        if(!passed&&r.status!=='SUCCESS'){
          item.errorMessage=r.stderr||`Execution status: ${r.status}`;
        }
        results.push(item);
      }
      await audit(user.sub,'EVALUATE','PROBLEM',prob.id,{count:results.length});
      return ok(res,{results,quality:quality(b.sourceCode)});
    }
    if(p==='/api/codearena/submit'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req);const prob=await stmt('SELECT * FROM problems WHERE id=?').get(b.problemId);
      if(!prob)throw Object.assign(new Error('Problem not found'),{status:404});
      const subjectCode=(await stmt('SELECT code FROM subjects WHERE id=?').get(prob.subject_id))?.code||'';
      let lmsSectionId=b.sectionId||null;
      let assignment=null;
      if(user.role==='STUDENT'){
        assignment=await studentAssignment(user,b.problemId,lmsSectionId);
        lmsSectionId=assignment.section_id;
      }
      const examId=b.examId||null;
      if(examId){
        const ex=await stmt('SELECT * FROM exams WHERE id=?').get(examId);
        if(!ex||!ex.published||Date.now()<Date.parse(ex.starts_at)||Date.now()>Date.parse(ex.ends_at))throw Object.assign(new Error('Exam is not active'),{status:409});
        const member=await stmt('SELECT 1 FROM exam_problems WHERE exam_id=? AND problem_id=?').get(examId,b.problemId);if(!member)throw Object.assign(new Error('Problem is not part of this exam'),{status:403});
        const session=await stmt('SELECT * FROM exam_sessions WHERE exam_id=? AND user_id=? AND locked=0').get(examId,user.sub);if(!session)throw Object.assign(new Error('Active exam session required'),{status:403});
        const elig=await stmt("SELECT 1 FROM exam_eligibility WHERE user_id=? AND (subject_code=? OR subject_code='ALL') AND eligible=1 AND approved=1 LIMIT 1").get(user.sub,ex.subject_code);if(user.role==='STUDENT'&&!elig)throw Object.assign(new Error('Exam eligibility has not been approved'),{status:403});
        const count=Number((await stmt('SELECT COUNT(*) c FROM exam_submissions WHERE exam_id=? AND user_id=?').get(examId,user.sub)).c);if(count>=ex.submission_limit)throw Object.assign(new Error('Submission limit reached'),{status:429});
      }
      if(process.env.CODEARENA_EXTERNAL_WORKER!=='1' && process.env.CODEARENA_DOCKER!=='1' && !ALLOW_NATIVE_SANDBOX && !process.env.JUDGE0_URL) throw Object.assign(new Error('CodeArena execution is unavailable until Docker sandboxing is enabled'),{status:503});
      const id=randomUUID();
      await stmt('INSERT INTO submissions(id,user_id,problem_id,language,source_code,verdict,passed,total,runtime_ms,memory_mb,marks,created_at,quality_json,exam_id,lms_section_id,queue_status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,user.sub,b.problemId,b.language,b.sourceCode,'PENDING',0,0,0,0,0,now(),JSON.stringify(quality(b.sourceCode)),examId,lmsSectionId,'QUEUED');
      if(process.env.CODEARENA_EXTERNAL_WORKER==='1'){try{await enqueueExternalSubmission(id, examId ? 'priority' : 'standard');}catch(e){await stmt("UPDATE submissions SET queue_status='SYSTEM_ERROR',verdict='SYSTEM_ERROR' WHERE id=?").run(id);await audit(user.sub,'QUEUE_FAILURE','SUBMISSION',id,{error:e.message});throw e;}}else queue.enqueue(()=>processSubmission(id));
      if(examId)await stmt('INSERT INTO exam_submissions VALUES(?,?,?,?)').run(examId,user.sub,id,now());
      await lmsAudit(user,lmsSectionId,'CODE_SUBMISSION_CREATED',id,{problemId:b.problemId,examId});
      return ok(res,{submissionId:id,status:'QUEUED',verdict:'PENDING',lmsSectionId});
    }
    if(p.startsWith('/api/codearena/submissions/')&&req.method==='GET'){const user=await auth(req);const id=p.split('/').pop();const row=await stmt('SELECT * FROM submissions WHERE id=?').get(id);if(!row||row.user_id!==user.sub&&!['FACULTY','SUPER_ADMIN','COORDINATOR'].includes(user.role))throw Object.assign(new Error('Not found'),{status:404});return ok(res,{...row,quality:safeJson(row.quality_json)});}
    if(p==='/api/codearena/drafts'&&req.method==='GET'){const user=await auth(req);const row=await stmt('SELECT * FROM drafts WHERE user_id=? AND semester=? AND subject_code=? AND problem_id=? AND language=?').get(user.sub,u.searchParams.get('semester'),u.searchParams.get('subjectCode'),u.searchParams.get('problemId')||'',u.searchParams.get('language'));return ok(res,row||null);}
    if(p==='/api/codearena/drafts'&&req.method==='POST'){const user=await auth(req);const b=await body(req);const old=await stmt('SELECT * FROM drafts WHERE user_id=? AND semester=? AND subject_code=? AND problem_id=? AND language=?').get(user.sub,b.semester,b.subjectCode,b.problemId||'',b.language);const id=old?.id||randomUUID(),version=(old?.version||0)+1;if(old)await stmt('UPDATE drafts SET code=?,version=?,updated_at=? WHERE id=?').run(b.code,version,now(),id);else await stmt('INSERT INTO drafts(id,user_id,semester,subject_code,problem_id,language,code,version,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,user.sub,b.semester,b.subjectCode,b.problemId||'',b.language,b.code,version,now());await stmt('INSERT INTO draft_versions VALUES(?,?,?,?,?)').run(randomUUID(),id,version,b.code,now());return ok(res,{id,version,updatedAt:now()});}
    if(p==='/api/codearena/draft-versions'&&req.method==='GET'){const user=await auth(req);const rows=await stmt('SELECT dv.* FROM draft_versions dv JOIN drafts d ON d.id=dv.draft_id WHERE d.user_id=? ORDER BY dv.saved_at DESC LIMIT 100').all(user.sub);return ok(res,rows);}
    if(p==='/api/codearena/projects'&&req.method==='GET'){
      const user=await auth(req);
      const rows=await stmt('SELECT * FROM practice_projects WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);
      return ok(res,rows.map(r=>({id:r.id,projectName:r.project_name,subjectCode:r.subject_code||'',subjectName:r.subject_name||'',topic:r.topic||'',language:r.language,languageLabel:r.language_label||r.language,files:safeJson(r.files_json,[]),lastModified:r.updated_at})));
    }
    if(p==='/api/codearena/projects'&&req.method==='POST'){
      const user=await auth(req);
      const b=await body(req);
      const id=String(b.id||randomUUID());
      const projectName=String(b.projectName||b.projectTitle||'Untitled Project').trim()||'Untitled Project';
      const files=Array.isArray(b.files)?b.files.map(f=>({name:String(f.name||'main.py'),content:String(f.content??'')})):[];
      const timestamp=now();
      const existing=await stmt('SELECT id,user_id FROM practice_projects WHERE id=?').get(id);
      if(existing && existing.user_id!==user.sub)throw Object.assign(new Error('Forbidden'),{status:403});
      if(existing){
        await stmt('UPDATE practice_projects SET project_name=?,subject_code=?,subject_name=?,topic=?,language=?,language_label=?,files_json=?,updated_at=? WHERE id=? AND user_id=?').run(projectName,b.subjectCode||'',b.subjectName||'',b.topic||'',b.language||'python',b.languageLabel||b.language||'python',JSON.stringify(files),timestamp,id,user.sub);
      }else{
        await stmt('INSERT INTO practice_projects(id,user_id,project_name,subject_code,subject_name,topic,language,language_label,files_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,user.sub,projectName,b.subjectCode||'',b.subjectName||'',b.topic||'',b.language||'python',b.languageLabel||b.language||'python',JSON.stringify(files),timestamp);
      }
      const allStudentRows=await stmt('SELECT * FROM practice_projects WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);
      const r2Sync=await syncStudentProjectsIndexToR2(user.usn||user.sub,allStudentRows);
      return ok(res,{id,projectName,subjectCode:b.subjectCode||'',subjectName:b.subjectName||'',topic:b.topic||'',language:b.language||'python',languageLabel:b.languageLabel||b.language||'python',files,lastModified:timestamp,r2IndexKey:r2Sync.r2Key});
    }
    if(p.match(/^\/api\/codearena\/projects\/[^/]+$/)&&req.method==='PATCH'){
      const user=await auth(req);
      const id=decodeURIComponent(p.split('/').pop()||'');
      const b=await body(req);
      const trimmed=String(b.projectName??b.projectTitle??'').trim();
      if(!trimmed)throw Object.assign(new Error('Project name cannot be empty'),{status:400});
      const existing=await stmt('SELECT * FROM practice_projects WHERE id=?').get(id);
      if(!existing)throw Object.assign(new Error('Project not found'),{status:404});
      if(existing.user_id!==user.sub)throw Object.assign(new Error('Forbidden'),{status:403});
      const timestamp=now();
      await stmt('UPDATE practice_projects SET project_name=?,updated_at=? WHERE id=? AND user_id=?').run(trimmed,timestamp,id,user.sub);
      const allStudentRows=await stmt('SELECT * FROM practice_projects WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);
      const r2Sync=await syncStudentProjectsIndexToR2(user.usn||user.sub,allStudentRows);
      return ok(res,{
        id:existing.id,
        projectName:trimmed,
        subjectCode:existing.subject_code||'',
        subjectName:existing.subject_name||'',
        topic:existing.topic||'',
        language:existing.language,
        languageLabel:existing.language_label||existing.language,
        files:safeJson(existing.files_json,[]),
        lastModified:timestamp,
        r2IndexKey:r2Sync.r2Key,
      });
    }
    if(p.match(/^\/api\/codearena\/projects\/[^/]+$/)&&req.method==='DELETE'){
      const user=await auth(req);
      const id=decodeURIComponent(p.split('/').pop()||'');
      await stmt('DELETE FROM practice_projects WHERE id=? AND user_id=?').run(id,user.sub);
      const allStudentRows=await stmt('SELECT * FROM practice_projects WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);
      await syncStudentProjectsIndexToR2(user.usn||user.sub,allStudentRows);
      return ok(res,{ok:true,id});
    }
    if(p==='/api/codearena/active-sessions'&&req.method==='GET'){
      await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);
      return ok(res,await listCombinedActiveStudentSessions());
    }
    if(p==='/api/codearena/active-sessions/start'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req).catch(()=>({}));
      const sessionId=String(b.sessionId||`PRAC:${user.sub}:${Date.now()}`);
      const existing=activeBrowserSessions.get(sessionId);
      const startedAt=existing?.startedAt||b.startedAt||now();
      const isNewSession=!existing && !notifiedSessionStarts.has(sessionId);
      activeBrowserSessions.set(sessionId,{
        sessionId,
        stationId:String(b.stationId||(b.mode==='EXAM'?'Remote':'Practice')),
        studentId:user.sub,
        studentUsn:String(b.studentUsn||user.usn||user.sub),
        studentName:String(b.studentName||user.name||'Student'),
        subjectCode:String(b.subjectCode||'PRG301'),
        language:String(b.language||'python'),
        currentProblemTitle:String(b.topicOrProblemTitle||b.problemTitle||'Free Practice'),
        assignedSetIndex:Number(b.assignedSetIndex||1),
        mode:String(b.mode||'PRACTICE').toUpperCase(),
        startedAt,
        lastHeartbeat:now(),
        activeSeconds:Number(b.activeSeconds||0),
        liveCode:String(b.liveCode||''),
      });
      if(isNewSession){
        notifiedSessionStarts.add(sessionId);
        const modeTxt=String(b.mode||'').toUpperCase()==='EXAM'?'Exam':/ai/i.test(String(b.mode||''))?'AI Practice':'Free Practice';
        await notifyFacultyUsers(
          'Student Session Started',
          `${String(b.studentName||user.name||'Student')} (${String(b.studentUsn||user.usn||user.sub)}) started ${modeTxt} in ${String(b.language||'python').toUpperCase()} (${String(b.stationId||'Practice')}).`,
          'INFO',
          { targetRoute: 'codearena:time-analysis' }
        );
      }
      void broadcastActiveSessionsSnapshot();
      return ok(res,{ok:true,sessionId,startedAt});
    }
    if(p==='/api/codearena/active-sessions/heartbeat'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req).catch(()=>({}));
      const sessionId=String(b.sessionId||'');
      if(!sessionId)throw Object.assign(new Error('sessionId required'),{status:400});
      const existing=activeBrowserSessions.get(sessionId);
      const startedAt=existing?.startedAt||b.startedAt||now();
      activeBrowserSessions.set(sessionId,{
        sessionId,
        stationId:String(b.stationId||existing?.stationId||(b.mode==='EXAM'?'Remote':'Practice')),
        studentId:user.sub,
        studentUsn:String(b.studentUsn||existing?.studentUsn||user.usn||user.sub),
        studentName:String(b.studentName||existing?.studentName||user.name||'Student'),
        subjectCode:String(b.subjectCode||existing?.subjectCode||'PRG301'),
        language:String(b.language||existing?.language||'python'),
        currentProblemTitle:String(b.topicOrProblemTitle||existing?.currentProblemTitle||'Free Practice'),
        assignedSetIndex:Number(b.assignedSetIndex||existing?.assignedSetIndex||1),
        mode:String(b.mode||existing?.mode||'PRACTICE').toUpperCase(),
        startedAt,
        lastHeartbeat:now(),
        activeSeconds:Number(b.activeSeconds??existing?.activeSeconds??0),
        liveCode:b.liveCode!==undefined?String(b.liveCode):(existing?.liveCode||''),
      });
      void broadcastActiveSessionsSnapshot();
      return ok(res,{ok:true,sessionId,lastHeartbeat:now()});
    }
    if(p==='/api/codearena/active-sessions/end'&&req.method==='POST'){
      const user=await auth(req);const b=await body(req).catch(()=>({}));
      const sessionId=String(b.sessionId||'');
      if(sessionId){
        activeBrowserSessions.delete(sessionId);
      }else{
        for(const [k,s] of activeBrowserSessions.entries()){
          if(s.studentId===user.sub||s.studentUsn===user.usn)activeBrowserSessions.delete(k);
        }
      }
      if(b.stationId && /^PC-\d+$/i.test(b.stationId)){
        await stmt("UPDATE stations SET status='OPERATIONAL',student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL,last_heartbeat=? WHERE id=? AND student_usn=?").run(now(),b.stationId,user.usn||user.sub);
        const updated=await stmt('SELECT * FROM stations WHERE id=?').get(b.stationId);
        if(updated)broadcastStationHeartbeat(updated);
      }
      void broadcastActiveSessionsSnapshot();
      return ok(res,{ok:true});
    }
    if(p==='/api/codearena/stations'&&req.method==='GET'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);return ok(res,await stmt('SELECT id,station_number,ip_address,row_name,os,cpu_cores,ram_gb,gpu_model,sandbox_runtime,status,cpu_usage_pct,ram_usage_pct,student_usn,student_name,subject_code,language,current_problem_title,assigned_set_index,session_minutes,active_minutes,idle_minutes,total_submissions,accepted_submissions,last_heartbeat,incident_notes,hardware_json FROM stations ORDER BY station_number').all());}
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/heartbeat$/)&&req.method==='POST'){const id=p.split('/')[4];const station=await stmt('SELECT agent_token FROM stations WHERE id=?').get(id);if(!station)throw Object.assign(new Error('Station not found'),{status:404});if((req.headers['x-station-token']||'')!==station.agent_token && process.env.CODEARENA_ALLOW_ANONYMOUS_HEARTBEAT!=='1')throw Object.assign(new Error('Station authentication required'),{status:401});const b=await body(req);await stmt('UPDATE stations SET status=?,ip_address=?,cpu_usage_pct=?,ram_usage_pct=?,student_usn=?,student_name=?,subject_code=?,language=?,current_problem_title=?,session_minutes=?,active_minutes=?,idle_minutes=?,total_submissions=?,accepted_submissions=?,last_heartbeat=?,hardware_json=? WHERE id=?').run(b.status||'OPERATIONAL',b.ipAddress||'',b.cpuUsagePct||0,b.ramUsagePct||0,b.studentUsn||null,b.studentName||null,b.subjectCode||null,b.language||null,b.currentProblemTitle||null,b.sessionMinutes||0,b.activeMinutes||0,b.idleMinutes||0,b.totalSubmissions||0,b.acceptedSubmissions||0,now(),JSON.stringify(b.hardware||{}),id);const updated=await stmt('SELECT * FROM stations WHERE id=?').get(id);if(updated)broadcastStationHeartbeat(updated);return ok(res,{ok:true,stationId:id,lastHeartbeat:now()});}
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/live-code$/)&&req.method==='GET'){
      await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);
      const id=decodeURIComponent(p.split('/')[4]||'');
      const browserSess=activeBrowserSessions.get(id);
      if(browserSess){
        return ok(res,{stationId:browserSess.stationId,studentName:browserSess.studentName,studentUsn:browserSess.studentUsn,language:browserSess.language,problemTitle:browserSess.currentProblemTitle,source:'live-session',code:browserSess.liveCode||`// Active ${browserSess.mode} session (${browserSess.language})`,updatedAt:browserSess.lastHeartbeat,lastSubmission:null});
      }
      const station=await stmt('SELECT * FROM stations WHERE id=?').get(id);
      if(!station)throw Object.assign(new Error('Station not found'),{status:404});
      const student=station.student_usn?await stmt('SELECT id,name,usn FROM users WHERE usn=? OR id=?').get(station.student_usn,station.student_usn):null;
      const problem=station.current_problem_title?await stmt('SELECT id,title,starter_codes FROM problems WHERE title=?').get(station.current_problem_title):null;
      let latestSubmission=null, latestDraft=null;
      if(student){
        latestSubmission=await stmt('SELECT id,language,source_code,verdict,passed,total,runtime_ms,memory_mb,created_at FROM submissions WHERE user_id=? ORDER BY created_at DESC LIMIT 1').get(student.id);
        latestDraft=await stmt('SELECT id,language,code,version,updated_at FROM drafts WHERE user_id=? ORDER BY updated_at DESC LIMIT 1').get(student.id);
      }
      const starterMap=problem?safeJson(problem.starter_codes):{};
      const lang=latestDraft?.language||latestSubmission?.language||station.language||'python';
      const code=latestDraft?.code||latestSubmission?.source_code||starterMap[lang]||`# Active sandbox session on ${station.id}\n# Student: ${station.student_name || 'N/A'} (${station.student_usn || 'N/A'})\n# Problem: ${station.current_problem_title || 'N/A'}\n`;
      return ok(res,{stationId:station.id,studentName:station.student_name,studentUsn:station.student_usn,language:lang,problemTitle:station.current_problem_title,source:latestDraft?'draft':latestSubmission?'submission':'starter',code,updatedAt:latestDraft?.updated_at||latestSubmission?.created_at||station.last_heartbeat,lastSubmission:latestSubmission});
    }
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/terminate-session$/)&&req.method==='POST'){
      const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);
      const id=decodeURIComponent(p.split('/')[4]||'');
      if(activeBrowserSessions.has(id)){
        const prev=activeBrowserSessions.get(id);
        activeBrowserSessions.delete(id);
        void broadcastActiveSessionsSnapshot();
        await audit(user.sub,'TERMINATE_SANDBOX_SESSION','STATION',id,{previousStudent:prev?.studentUsn});
        return ok(res,{ok:true,stationId:id,status:'OFFLINE'});
      }
      const station=await stmt('SELECT * FROM stations WHERE id=?').get(id);
      if(!station)throw Object.assign(new Error('Station not found'),{status:404});
      const commandId=randomUUID();
      await stmt('INSERT INTO station_commands VALUES(?,?,?,?,?,?,?)').run(commandId,id,'TERMINATE_SESSION','COMPLETED',now(),now(),'Terminated by faculty');
      await stmt("UPDATE stations SET status='OFFLINE',student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL,session_minutes=0,active_minutes=0,idle_minutes=0,last_heartbeat=? WHERE id=?").run(now(),id);
      const updated=await stmt('SELECT * FROM stations WHERE id=?').get(id);
      if(updated)broadcastStationHeartbeat(updated);
      await audit(user.sub,'TERMINATE_SANDBOX_SESSION','STATION',id,{previousStudent:station.student_usn,commandId});
      return ok(res,{ok:true,stationId:id,status:'OFFLINE'});
    }
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/(reboot|reset)$/)&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','LAB_INSTRUCTOR']);const id=p.split('/')[4];const action=p.split('/').pop();if(!(await stmt('SELECT 1 FROM stations WHERE id=?').get(id)))throw Object.assign(new Error('Station not found'),{status:404});const commandId=randomUUID();await stmt('INSERT INTO station_commands VALUES(?,?,?,?,?,?,?)').run(commandId,id,action==='reboot'?'REBOOT':'RESET','QUEUED',now(),null,null);await stmt('UPDATE stations SET status=? WHERE id=?').run(action==='reboot'?'REBOOTING':'RESETTING',id);sendStationCommand(id,{id:commandId,command:action==='reboot'?'REBOOT':'RESET'});await audit(user.sub,'STATION_ACTION','STATION',id,{action,commandId});return ok(res,{ok:true,commandId,status:'QUEUED'});}
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/agent-credentials$/)&&req.method==='POST'){const user=await auth(req,['SUPER_ADMIN']);const id=p.split('/')[4];if(!(await stmt('SELECT 1 FROM stations WHERE id=?').get(id)))throw Object.assign(new Error('Station not found'),{status:404});const token=randomBytes(32).toString('hex');await stmt('UPDATE stations SET agent_token=? WHERE id=?').run(token,id);await audit(user.sub,'ROTATE_STATION_TOKEN','STATION',id,{});return ok(res,{stationId:id,token});}
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/commands$/)&&req.method==='GET'){const id=p.split('/')[4];const station=await stmt('SELECT agent_token FROM stations WHERE id=?').get(id);if(!station)throw Object.assign(new Error('Station not found'),{status:404});if((req.headers['x-station-token']||'')!==station.agent_token)throw Object.assign(new Error('Station authentication required'),{status:401});return ok(res,await stmt("SELECT id,command,created_at FROM station_commands WHERE station_id=? AND status='QUEUED' ORDER BY created_at LIMIT 5").all(id));}
    if(p.match(/^\/api\/codearena\/stations\/[^/]+\/commands\/[^/]+\/ack$/)&&req.method==='POST'){const parts=p.split('/');const stationId=parts[4],commandId=parts[6];const station=await stmt('SELECT agent_token FROM stations WHERE id=?').get(stationId);if(!station||req.headers['x-station-token']!==station.agent_token)throw Object.assign(new Error('Station authentication required'),{status:401});const b=await body(req);await stmt('UPDATE station_commands SET status=?,acknowledged_at=?,result=? WHERE id=? AND station_id=?').run(b.status==='SUCCESS'?'COMPLETED':'FAILED',now(),b.result||'',commandId,stationId);if(b.status==='SUCCESS')await stmt('UPDATE stations SET status=? WHERE id=?').run('OPERATIONAL',stationId);return ok(res,{ok:true});}
    if(p==='/api/codearena/stations/reset'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','LAB_INSTRUCTOR']);await stmt('UPDATE stations SET status=CASE WHEN status=\'MAINTENANCE\' THEN status ELSE \'OPERATIONAL\' END,student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL').run();await audit(user.sub,'RESET_ALL','STATION','ALL',{});return ok(res,{ok:true});}
    if(p==='/api/codearena/tickets'&&req.method==='GET'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);return ok(res,await stmt('SELECT * FROM tickets ORDER BY reported_at DESC').all());}
    if(p==='/api/codearena/tickets'&&req.method==='POST'){const user=await auth(req);const b=await body(req);const id=randomUUID();await stmt('INSERT INTO tickets VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,b.stationId,b.category||'OTHER',b.severity||'LOW',b.description,user.sub,now(),'OPEN',null,null);await audit(user.sub,'CREATE','TICKET',id,b);return ok(res,{id,status:'OPEN'});}
    if(p.match(/^\/api\/codearena\/tickets\/[^/]+\/(resolve|assign)$/)&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','LAB_INSTRUCTOR']);const id=p.split('/')[4],action=p.split('/').pop(),b=await body(req);await stmt('UPDATE tickets SET status=?,assigned_to=?,resolved_at=? WHERE id=?').run(action==='resolve'?'RESOLVED':'ASSIGNED',b.assignedTo||user.sub,action==='resolve'?now():null,id);return ok(res,{ok:true});}
    if(p==='/api/codearena/telemetry'&&req.method==='GET'){
      const user=await auth(req);
      const isFaculty=['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR'].includes(user.role);
      const rows=isFaculty
        ?await stmt("SELECT id,user_id,subject_code,minutes,metadata_json,created_at FROM learning_events WHERE event_type='PRACTICE_SESSION' ORDER BY created_at DESC LIMIT 250").all()
        :await stmt("SELECT id,user_id,subject_code,minutes,metadata_json,created_at FROM learning_events WHERE event_type='PRACTICE_SESSION' AND user_id=? ORDER BY created_at DESC LIMIT 100").all(user.sub);
      const logs=rows.map((r)=>{
        const m=safeJson(r.metadata_json,{});
        const activeSeconds=Number(m.activeSeconds??m.timeSpentSeconds??Number(r.minutes||0)*60);
        const idleSeconds=Number(m.idleSeconds??0);
        const ratio=activeSeconds+idleSeconds>0?Math.round((activeSeconds/(activeSeconds+idleSeconds))*100):Number(m.activeTypingRatio??100);
        const totalTests=Number(m.totalTests??0);
        const passedTests=Number(m.passedTests??0);
        const computedPassRate=totalTests>0?Math.round((passedTests/totalTests)*100):(m.testPassRate===null||m.testPassRate===undefined?null:Number(m.testPassRate));
        return {
          id:r.id,
          studentName:m.studentName||'Student',
          studentUsn:m.studentUsn||m.usn||r.user_id,
          subjectCode:m.subjectCode||r.subject_code||'PRG301',
          subjectName:m.subjectName||'',
          school:m.school||'School of Engineering (MCA / CS)',
          practiceMode:m.practiceMode==='Exam'||m.mode==='EXAM'?'Exam':(m.practiceMode==='AI Practice'||m.mode==='AI_PRACTICE'?'AI Practice':'Free Practice'),
          language:String(m.language||'python'),
          topicOrProject:m.topicOrProject||'Practice Sandbox',
          stationId:m.stationId||(m.practiceMode==='AI Practice'?'AI Studio':'Free Sandbox'),
          timeSpentSeconds:activeSeconds,
          activeSeconds,
          idleSeconds,
          runsCount:Number(m.runsCount??0),
          passedTests,
          totalTests,
          testPassRate:computedPassRate,
          activeTypingRatio:ratio,
          status:m.status==='Completed'?'Completed':'In Progress',
          sessionStartedAt:m.sessionStartedAt||r.created_at,
          timestamp:m.timestamp||r.created_at,
        };
      });
      const activeSessions=isFaculty?await listCombinedActiveStudentSessions():[];
      return ok(res,{activeSessions,logs});
    }
    if(p==='/api/codearena/telemetry'&&req.method==='POST'){
      const user=await auth(req);
      const b=await body(req).catch(()=>({}));
      const sid=String(b.sessionId||b.id||`TEL_${user.sub}_${Date.now()}`);
      const rawMode=String(b.mode||b.practiceMode||'Free Practice');
      const modeLabel=/exam/i.test(rawMode)?'Exam':/ai/i.test(rawMode)?'AI Practice':'Free Practice';
      const subjectCode=String(b.subjectCode||'PRG301');
      const studentName=String(b.studentName||user.name||'Student');
      const studentUsn=String(b.usn||b.studentUsn||user.usn||user.sub);
      const activeSeconds=Math.max(0,Math.round(Number(b.activeSeconds??b.timeSpentSeconds??0)));
      const idleSeconds=Math.max(0,Math.round(Number(b.idleSeconds??0)));
      const totalSeconds=activeSeconds+idleSeconds;
      const activeTypingRatio=totalSeconds>0?Math.max(0,Math.min(100,Math.round((activeSeconds/totalSeconds)*100))):Number(b.activeTypingRatio??100);
      const passedTests=Math.max(0,Math.round(Number(b.passedTests??0)));
      const totalTests=Math.max(0,Math.round(Number(b.totalTests??0)));
      const testPassRate=totalTests>0?Math.max(0,Math.min(100,Math.round((passedTests/totalTests)*100))):(b.testPassRate===null||b.testPassRate===undefined?null:Math.round(Number(b.testPassRate)));
      const isActive=String(b.status||'ACTIVE').toUpperCase()==='ACTIVE'||b.status==='In Progress';
      const statusLabel=isActive?'In Progress':'Completed';
      const stationId=String(b.stationId||(modeLabel==='Exam'?'Remote':modeLabel==='AI Practice'?'AI Studio':'Free Sandbox'));
      const ts=String(b.timestamp||now());
      const startedAt=String(b.sessionStartedAt||activeBrowserSessions.get(sid)?.startedAt||ts);

      if(isActive){
        const isNewTelemetrySession=!activeBrowserSessions.has(sid) && !notifiedSessionStarts.has(sid);
        activeBrowserSessions.set(sid,{
          sessionId:sid,
          stationId,
          studentId:user.sub,
          studentUsn,
          studentName,
          subjectCode,
          language:String(b.language||'python'),
          currentProblemTitle:String(b.topicOrProject||`${modeLabel} Session`),
          assignedSetIndex:Number(b.assignedSetIndex||1),
          mode:modeLabel==='Exam'?'EXAM':'PRACTICE',
          startedAt,
          lastHeartbeat:now(),
          activeSeconds,
          liveCode:String(b.liveCode||''),
        });
        if(isNewTelemetrySession){
          notifiedSessionStarts.add(sid);
          await notifyFacultyUsers(
            'Student Session Started',
            `${studentName} (${studentUsn}) started ${modeLabel} in ${String(b.language||'python').toUpperCase()} (${stationId}).`,
            'INFO',
            { targetRoute: 'codearena:time-analysis' }
          );
        }
      }else{
        activeBrowserSessions.delete(sid);
        if(/^PC-\d+$/i.test(stationId)){
          await stmt("UPDATE stations SET status='OPERATIONAL',student_usn=NULL,student_name=NULL,current_problem_title=NULL,assigned_set_index=NULL,last_heartbeat=? WHERE id=? AND student_usn=?").run(now(),stationId,studentUsn);
          const updatedSt=await stmt('SELECT * FROM stations WHERE id=?').get(stationId);
          if(updatedSt)broadcastStationHeartbeat(updatedSt);
        }
      }

      const entry={
        id:sid,
        studentName,
        studentUsn,
        subjectCode,
        subjectName:String(b.subjectName||''),
        school:String(b.school||'School of Engineering (MCA / CS)'),
        practiceMode:modeLabel,
        language:String(b.language||'python'),
        topicOrProject:String(b.topicOrProject||`${modeLabel} Session`),
        stationId,
        timeSpentSeconds:activeSeconds,
        activeSeconds,
        idleSeconds,
        runsCount:Math.max(0,Math.round(Number(b.runsCount||0))),
        passedTests,
        totalTests,
        testPassRate,
        activeTypingRatio,
        status:statusLabel,
        sessionStartedAt:startedAt,
        timestamp:ts,
      };
      const minutes=Math.max(1,Math.round(activeSeconds/60));
      const existing=await stmt('SELECT id FROM learning_events WHERE id=?').get(sid);
      if(existing){
        await stmt('UPDATE learning_events SET subject_code=?,minutes=?,metadata_json=?,created_at=? WHERE id=?').run(
          subjectCode,minutes,JSON.stringify(entry),ts,sid
        );
      }else{
        await stmt('INSERT INTO learning_events VALUES(?,?,?,?,?,?,?)').run(
          sid,user.sub,subjectCode,'PRACTICE_SESSION',minutes,JSON.stringify(entry),ts
        );
      }
      const studentRows=await stmt("SELECT metadata_json FROM learning_events WHERE event_type='PRACTICE_SESSION' AND user_id=? ORDER BY created_at DESC LIMIT 50").all(user.sub);
      const r2=await syncPracticeLogsToR2(studentUsn,studentRows.map((row)=>safeJson(row.metadata_json,{})));
      void broadcastActiveSessionsSnapshot();
      broadcastTelemetryEvent('PRACTICE_LOG_UPDATED',{entry});
      return ok(res,{ok:true,entry,r2IndexKey:r2.r2Key});
    }
    if(p==='/api/codearena/practice-logs'&&req.method==='GET'){
      const user=await auth(req);
      const isFaculty=['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR'].includes(user.role);
      const rows=isFaculty
        ?await stmt("SELECT id,user_id,subject_code,minutes,metadata_json,created_at FROM learning_events WHERE event_type='PRACTICE_SESSION' ORDER BY created_at DESC LIMIT 250").all()
        :await stmt("SELECT id,user_id,subject_code,minutes,metadata_json,created_at FROM learning_events WHERE event_type='PRACTICE_SESSION' AND user_id=? ORDER BY created_at DESC LIMIT 100").all(user.sub);
      const items=rows.map((r)=>{
        const m=safeJson(r.metadata_json,{});
        return {
          id:r.id,
          studentName:m.studentName||'Student',
          studentUsn:m.studentUsn||r.user_id,
          subjectCode:m.subjectCode||r.subject_code||'PRG301',
          subjectName:m.subjectName||'',
          school:m.school||'School of Engineering (MCA / CS)',
          practiceMode:m.practiceMode==='Exam'||m.mode==='EXAM'?'Exam':(m.practiceMode==='AI Practice'||m.mode==='AI_PRACTICE'?'AI Practice':'Free Practice'),
          language:String(m.language||'python'),
          topicOrProject:m.topicOrProject||'Practice Sandbox',
          stationId:m.stationId||(m.practiceMode==='AI Practice'?'AI Studio':'Free Sandbox'),
          timeSpentSeconds:Number(m.activeSeconds??m.timeSpentSeconds??Number(r.minutes||0)*60),
          activeSeconds:Number(m.activeSeconds??m.timeSpentSeconds??Number(r.minutes||0)*60),
          idleSeconds:Number(m.idleSeconds??0),
          runsCount:Number(m.runsCount??0),
          passedTests:Number(m.passedTests??0),
          totalTests:Number(m.totalTests??0),
          testPassRate:m.testPassRate===null||m.testPassRate===undefined?null:Number(m.testPassRate),
          activeTypingRatio:Number(m.activeTypingRatio??100),
          status:m.status==='Completed'?'Completed':'In Progress',
          timestamp:m.timestamp||r.created_at,
        };
      });
      return ok(res,items);
    }
    if(p==='/api/codearena/practice-logs'&&req.method==='POST'){
      const user=await auth(req);
      const b=await body(req).catch(()=>({}));
      const id=String(b.id||`PLOG_${user.sub}_${Date.now()}`);
      const subjectCode=String(b.subjectCode||'PRG301');
      const timeSpentSeconds=Math.max(0,Math.round(Number(b.timeSpentSeconds||0)));
      const minutes=Math.max(1,Math.round(timeSpentSeconds/60));
      const ts=String(b.timestamp||now());
      const entry={
        id,
        studentName:String(b.studentName||user.name||'Student'),
        studentUsn:String(b.studentUsn||user.usn||user.sub),
        subjectCode,
        subjectName:String(b.subjectName||''),
        school:String(b.school||'School of Engineering (MCA / CS)'),
        practiceMode:b.practiceMode==='AI Practice'?'AI Practice':'Free Practice',
        language:String(b.language||'python'),
        topicOrProject:String(b.topicOrProject||'Practice Sandbox'),
        timeSpentSeconds,
        runsCount:Math.max(0,Math.round(Number(b.runsCount||0))),
        testPassRate:b.testPassRate===null||b.testPassRate===undefined?null:Math.max(0,Math.min(100,Math.round(Number(b.testPassRate)))),
        activeTypingRatio:Math.max(0,Math.min(100,Math.round(Number(b.activeTypingRatio??100)))),
        status:b.status==='Completed'?'Completed':'In Progress',
        timestamp:ts,
      };
      const existing=await stmt('SELECT id FROM learning_events WHERE id=?').get(id);
      if(existing){
        await stmt('UPDATE learning_events SET subject_code=?,minutes=?,metadata_json=?,created_at=? WHERE id=?').run(
          subjectCode,minutes,JSON.stringify(entry),ts,id
        );
      }else{
        await stmt('INSERT INTO learning_events VALUES(?,?,?,?,?,?,?)').run(
          id,user.sub,subjectCode,'PRACTICE_SESSION',minutes,JSON.stringify(entry),ts
        );
      }
      const studentRows=await stmt("SELECT metadata_json FROM learning_events WHERE event_type='PRACTICE_SESSION' AND user_id=? ORDER BY created_at DESC LIMIT 50").all(user.sub);
      const r2=await syncPracticeLogsToR2(entry.studentUsn,studentRows.map((row)=>safeJson(row.metadata_json,{})));
      broadcastTelemetryEvent('PRACTICE_LOG_UPDATED',{entry});
      return ok(res,{ok:true,entry,r2IndexKey:r2.r2Key});
    }
    if(p==='/api/codearena/time-records'){const user=await auth(req);const rows=await stmt("SELECT * FROM time_records WHERE usn=? OR ? IN ('FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR')").all(user.usn,user.role);return ok(res,rows);}
    if(p==='/api/codearena/time'&&req.method==='POST'){const user=await auth(req);const b=await body(req);const existing=await stmt('SELECT * FROM time_records WHERE usn=? AND subject_code=?').get(user.usn,b.subjectCode);const minutes=Number(b.minutes||0);if(existing)await stmt('UPDATE time_records SET total_hours=total_hours+?,weekly_hours=weekly_hours+?,active_ratio=?,submissions=submissions+?,accuracy=?,last_active=?,status=? WHERE usn=? AND subject_code=?').run(minutes/60,minutes/60,b.activeRatio||existing.active_ratio,b.submissions||0,b.accuracy||existing.accuracy,now(),b.status||'ACTIVE',user.usn,b.subjectCode);else await stmt('INSERT INTO time_records VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(user.usn,user.name,b.school||'',b.subjectCode,b.subjectName||'',minutes/60,minutes/60,b.activeRatio||1,b.submissions||0,b.accuracy||0,b.assignedStation||'',now(),b.status||'ACTIVE');await stmt('INSERT INTO learning_events VALUES(?,?,?,?,?,?,?)').run(randomUUID(),user.sub,b.subjectCode,'CODING',minutes,JSON.stringify(b),now());return ok(res,{ok:true});}
    if(p==='/api/codearena/plagiarism'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);return ok(res,await stmt('SELECT pr.*,s.source_code,s.user_id FROM plagiarism_reviews pr JOIN submissions s ON s.id=pr.submission_id ORDER BY pr.similarity DESC').all());}
    if(p==='/api/codearena/plagiarism-audit'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);const subs=await stmt(`SELECT * FROM submissions ${b.problemId?'WHERE problem_id=?':''} ORDER BY created_at DESC LIMIT 300`).all(...(b.problemId?[b.problemId]:[]));const out=[];for(let i=0;i<subs.length;i++)for(let j=i+1;j<subs.length;j++){const analysis=analyzePlagiarism(subs[i].source_code,subs[j].source_code);const score=analysis.score;if(score>=55){const id=randomUUID();const evidence={engine:'language-agnostic structural token + Winnowing',hashMatches:analysis.winnowingHashMatchCount,tokensA:analysis.tokensA,tokensB:analysis.tokensB,flaggedLogicClones:analysis.flaggedLogicClones};await stmt('INSERT INTO plagiarism_reviews VALUES(?,?,?,?,?,?,?,?)').run(id,subs[i].id,subs[j].id,score,JSON.stringify(evidence),'PENDING',null,null);out.push({id,submissionId:subs[i].id,comparedSubmissionId:subs[j].id,similarity:score,structuralSimilarityPercentage:score,winnowingHashMatchCount:analysis.winnowingHashMatchCount,flaggedLogicClones:analysis.flaggedLogicClones,status:'PENDING',evidence});}}await audit(user.sub,'PLAGIARISM_AUDIT','SUBMISSION',b.problemId||'ALL',{pairs:out.length});return ok(res,out);}
    if(p.match(/^\/api\/codearena\/plagiarism-reviews\/[^/]+$/)&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const id=p.split('/').pop(),b=await body(req);await stmt('UPDATE plagiarism_reviews SET status=?,reviewed_by=?,reviewed_at=? WHERE id=?').run(b.status||'REVIEWED',user.sub,now(),id);return ok(res,{ok:true});}
    if(p==='/api/codearena/analytics'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR','LAB_INSTRUCTOR']);return ok(res,{submissions:Number((await stmt('SELECT COUNT(*) c FROM submissions').get()).c),accepted:Number((await stmt("SELECT COUNT(*) c FROM submissions WHERE verdict='ACCEPTED'").get()).c),students:Number((await stmt('SELECT COUNT(DISTINCT user_id) c FROM submissions').get()).c),onlineStations:Number((await stmt("SELECT COUNT(*) c FROM stations WHERE status NOT IN ('OFFLINE','MAINTENANCE') AND last_heartbeat>datetime('now','-30 seconds')").get()).c),queue:queue.pending.length+queue.running,avgMarks:Number((await stmt('SELECT COALESCE(AVG(marks),0) v FROM submissions WHERE queue_status=\'COMPLETED\'').get()).v)});}
    if(p==='/api/codearena/learning-insights'){const user=await auth(req);const minHours=Number(process.env.CODEARENA_MIN_LEARNING_HOURS||5);const rows=await stmt('SELECT su.code subject_code,COUNT(*) submissions,AVG(s.marks) "avgMarks" FROM submissions s JOIN problems p ON p.id=s.problem_id JOIN subjects su ON su.id=p.subject_id WHERE s.user_id=? GROUP BY su.code').all(user.sub);const weak=rows.filter(x=>Number(x.avgMarks||0)<60).map(x=>x.subject_code);for(const subjectCode of weak){const exists=await stmt('SELECT id FROM remedial_assignments WHERE user_id=? AND subject_code=? AND status!=\'COMPLETED\'').get(user.sub,subjectCode);if(!exists)await stmt('INSERT OR IGNORE INTO remedial_assignments VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),user.sub,subjectCode,'Weak-topic remedial practice',30,0,'REQUIRED',now(),null);}const hours=Number((await stmt('SELECT COALESCE(SUM(total_hours),0) h FROM time_records WHERE usn=?').get(user.usn))?.h||0);const remedial=await stmt('SELECT * FROM remedial_assignments WHERE user_id=? AND status!=\'COMPLETED\'').all(user.sub);const autoEligible=hours>=minHours&&remedial.length===0;const approvals=await stmt('SELECT * FROM exam_eligibility WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);const approved=approvals.length?approvals.every(x=>Number(x.approved)===1):false;return ok(res,{hours,minLearningHours:minHours,weakTopics:weak,remedialRequired:remedial.length>0,remedialAssignments:remedial,autoEligible,facultyApproved:approved,approvalRequired:true,examEligible:autoEligible&&approved,subjects:rows});}
    if(p==='/api/codearena/remedial'){const user=await auth(req);return ok(res,await stmt('SELECT * FROM remedial_assignments WHERE user_id=? ORDER BY created_at DESC').all(user.sub));}
    if(p==='/api/codearena/remedial/complete'&&req.method==='POST'){const user=await auth(req);const b=await body(req);const a=await stmt('SELECT * FROM remedial_assignments WHERE id=? AND user_id=?').get(b.id,user.sub);if(!a)throw Object.assign(new Error('Remedial assignment not found'),{status:404});const minutes=Math.max(0,Number(b.minutes||a.required_minutes));const done=Math.min(Number(a.required_minutes||30),Number(a.completed_minutes||0)+minutes);const status=done>=Number(a.required_minutes||30)?'COMPLETED':'IN_PROGRESS';await stmt('UPDATE remedial_assignments SET completed_minutes=?,status=?,completed_at=? WHERE id=?').run(done,status,status==='COMPLETED'?now():null,a.id);await stmt('INSERT INTO learning_events VALUES(?,?,?,?,?,?,?)').run(randomUUID(),user.sub,a.subject_code,'REMEDIAL',minutes,JSON.stringify({assignmentId:a.id}),now());return ok(res,{ok:true,status,completedMinutes:done});}
    if(p==='/api/codearena/eligibility'&&req.method==='GET'){const user=await auth(req);return ok(res,await stmt('SELECT * FROM exam_eligibility WHERE user_id=? ORDER BY subject_code').all(user.sub));}
    if(p==='/api/codearena/eligibility/approve'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);const target=await stmt('SELECT id FROM users WHERE usn=? OR id=?').get(b.usn||'',b.userId||'');if(!target)throw Object.assign(new Error('Student not found'),{status:404});const subject=b.subjectCode||'ALL';const existingEligibility=await stmt('SELECT user_id FROM exam_eligibility WHERE user_id=? AND subject_code=?').get(target.id,subject);if(existingEligibility)await stmt('UPDATE exam_eligibility SET eligible=1,approved=1,approved_by=?,approved_at=?,reason=?,updated_at=? WHERE user_id=? AND subject_code=?').run(user.sub,now(),b.reason||'Faculty approval',now(),target.id,subject);else await stmt('INSERT INTO exam_eligibility VALUES(?,?,?,?,?,?,?,?)').run(target.id,subject,1,1,user.sub,now(),b.reason||'Faculty approval',now());await audit(user.sub,'APPROVE_EXAM_ELIGIBILITY','USER',target.id,{subjectCode:subject,reason:b.reason||''});return ok(res,{ok:true,userId:target.id,subjectCode:subject,approvedBy:user.sub});}

    if(p==='/api/codearena/broadcasts'&&req.method==='GET')return ok(res,await stmt('SELECT * FROM broadcasts WHERE active=1 ORDER BY created_at DESC').all());
    if(p==='/api/codearena/broadcasts'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','LAB_INSTRUCTOR']);const b=await body(req);const id=randomUUID();await stmt('INSERT INTO broadcasts VALUES(?,?,?,?,?,?)').run(id,b.message,b.severity||'INFO',user.sub,now(),1);for(const u of await stmt('SELECT id FROM users WHERE active=1').all())await notify(u.id,'CodeArena Lab Broadcast',b.message,b.severity||'INFO');return ok(res,{id});}
    if(p==='/api/codearena/notifications'&&req.method==='GET'){
      const user=await auth(req);
      const rows=await stmt('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(user.sub);
      return ok(res,rows.map((r)=>({
        ...r,
        read:Boolean(r.read_at),
        targetRoute:notificationMetaMap.get(r.id)?.targetRoute||inferNotificationRoute(r.title,user.role),
        createdAt:r.created_at,
      })));
    }
    if(p==='/api/codearena/notifications'&&req.method==='DELETE'){
      const user=await auth(req);
      await stmt('DELETE FROM notifications WHERE user_id=?').run(user.sub);
      return ok(res,{ok:true});
    }
    if(p==='/api/codearena/notifications/read-all'&&req.method==='POST'){
      const user=await auth(req);
      await stmt('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(now(),user.sub);
      return ok(res,{ok:true});
    }
    if(p.match(/^\/api\/codearena\/notifications\/[^/]+\/read$/)&&req.method==='POST'){const user=await auth(req);await stmt('UPDATE notifications SET read_at=? WHERE id=? AND user_id=?').run(now(),p.split('/')[4],user.sub);return ok(res,{ok:true});}
    if(p==='/api/codearena/exams'&&req.method==='GET'){await auth(req);return ok(res,await stmt('SELECT * FROM exams ORDER BY starts_at DESC').all());}
    if(p==='/api/codearena/exams'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);const id=randomUUID();await stmt('INSERT INTO exams VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,b.title,b.subjectCode,b.startsAt,b.endsAt,'SCHEDULED',b.submissionLimit||5,b.autoSubmit===false?0:1,b.published?1:0,user.sub,now());for(const pid of b.problemIds||[])await stmt('INSERT INTO exam_problems VALUES(?,?,?)').run(id,pid,(b.problemIds||[]).indexOf(pid)+1);await audit(user.sub,'CREATE','EXAM',id,b);return ok(res,{id});}
    if(p.match(/^\/api\/codearena\/exams\/[^/]+\/publish$/)&&req.method==='POST'){
      const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const id=p.split('/')[4];
      await stmt('UPDATE exams SET published=1,status=\'PUBLISHED\' WHERE id=?').run(id);
      const ex=await stmt('SELECT title,subject_code FROM exams WHERE id=?').get(id).catch(()=>null);
      if(ex){
        await notifyStudentUsers(
          'New CodeArena Exam Scheduled',
          `${ex.subject_code}: ${ex.title} has been published.`,
          'WARNING',
          { targetRoute: 'codearena:exam' }
        );
      }
      await audit(user.sub,'PUBLISH','EXAM',id,{});return ok(res,{ok:true});
    }
    if(p.match(/^\/api\/codearena\/exams\/[^/]+\/start$/)&&req.method==='POST'){const user=await auth(req);const id=p.split('/')[4],ex=await stmt('SELECT * FROM exams WHERE id=? AND published=1').get(id);if(!ex)throw Object.assign(new Error('Exam not found'),{status:404});if(Date.now()<Date.parse(ex.starts_at)||Date.now()>Date.parse(ex.ends_at))throw Object.assign(new Error('Exam is outside its active window'),{status:409});if(user.role==='STUDENT'){const enrolled=await stmt("SELECT 1 FROM lms_enrollments e JOIN lms_sections s ON s.id=e.section_id JOIN lms_courses c ON c.id=s.course_id WHERE e.user_id=? AND c.course_code=? AND e.enrollment_status IN ('ENROLLED','COMPLETED') LIMIT 1").get(user.sub,ex.subject_code);if(!enrolled)throw Object.assign(new Error('Active LMS enrollment is required for this course exam'),{status:403});const elig=await stmt("SELECT * FROM exam_eligibility WHERE user_id=? AND (subject_code=? OR subject_code='ALL') AND eligible=1 AND approved=1 LIMIT 1").get(user.sub,ex.subject_code);if(!elig)throw Object.assign(new Error('Exam eligibility requires completed learning/remedial criteria and faculty approval'),{status:403});}const existingSession=await stmt('SELECT id FROM exam_sessions WHERE exam_id=? AND user_id=?').get(id,user.sub);const sessionId=existingSession?.id||randomUUID();if(existingSession)await stmt('UPDATE exam_sessions SET last_seen_at=?,locked=0 WHERE id=?').run(now(),sessionId);else await stmt('INSERT INTO exam_sessions VALUES(?,?,?,?,?,?,?)').run(sessionId,id,user.sub,now(),now(),null,0);return ok(res,{sessionId,exam:ex});}
    if(p==='/api/codearena/question-bank'&&req.method==='GET'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);return ok(res,await stmt('SELECT p.*,COUNT(t.id) testcase_count FROM problems p LEFT JOIN test_cases t ON t.problem_id=p.id GROUP BY p.id ORDER BY p.updated_at DESC').all());}
    if(p==='/api/codearena/gradebook'&&req.method==='GET'){const user=await auth(req);const rows=['FACULTY','SUPER_ADMIN','COORDINATOR'].includes(user.role)?await stmt('SELECT * FROM gradebook ORDER BY updated_at DESC').all():await stmt('SELECT * FROM gradebook WHERE user_id=? ORDER BY updated_at DESC').all(user.sub);return ok(res,rows);}
    if(p==='/api/codearena/gradebook/override'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);await stmt('UPDATE gradebook SET marks=?,overridden=1,updated_at=? WHERE id=? AND locked=0').run(b.marks,now(),b.id);await audit(user.sub,'GRADE_OVERRIDE','GRADEBOOK',b.id,b);return ok(res,{ok:true});}
    if(p==='/api/codearena/gradebook/lock'&&req.method==='POST'){const user=await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const b=await body(req);await stmt('UPDATE gradebook SET locked=1,updated_at=? WHERE id=?').run(now(),b.id);await audit(user.sub,'GRADE_LOCK','GRADEBOOK',b.id,{});return ok(res,{ok:true});}
    if(p==='/api/internal/worker/claim'&&req.method==='POST'){
      if((req.headers['x-worker-secret']||'')!=(process.env.CODEARENA_WORKER_SECRET||'change-me-in-production'))throw Object.assign(new Error('Forbidden'),{status:403});
      const b=await body(req);
      const row=b.id?await stmt("SELECT s.*,p.title,p.points,p.time_limit_ms,p.memory_limit_mb FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.id=? AND s.queue_status='QUEUED'").get(b.id):await stmt("SELECT s.*,p.title,p.points,p.time_limit_ms,p.memory_limit_mb FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.queue_status='QUEUED' ORDER BY s.created_at LIMIT 1").get();
      if(!row)return ok(res,{job:null});
      const claimed=await stmt("UPDATE submissions SET queue_status='RUNNING',queue_started_at=? WHERE id=? AND queue_status='QUEUED'").run(now(),row.id);
      if(!claimed.changes)return ok(res,{job:null});
      const tests=await stmt('SELECT id,test_case_number,input,expected_output,is_hidden,weight FROM test_cases WHERE problem_id=? ORDER BY test_case_number').all(row.problem_id);
      return ok(res,{job:{id:row.id,sourceCode:row.source_code,language:row.language,problemId:row.problem_id,points:row.points,timeLimitMs:row.time_limit_ms,memoryLimitMb:row.memory_limit_mb,tests}});
    }
    if(p==='/api/internal/worker/requeue'&&req.method==='POST'){
      if((req.headers['x-worker-secret']||'')!==(process.env.CODEARENA_WORKER_SECRET||'change-me-in-production'))throw Object.assign(new Error('Forbidden'),{status:403});
      const b=await body(req);const id=String(b.id||'');if(!id)throw Object.assign(new Error('Submission id required'),{status:400});
      const changed=await stmt("UPDATE submissions SET queue_status='QUEUED',queue_started_at=NULL,verdict='PENDING' WHERE id=? AND queue_status='RUNNING'").run(id);
      if(changed.changes) await enqueueExternalSubmission(id);
      return ok(res,{ok:true,requeued:Boolean(changed.changes)});
    }
    if(p==='/api/internal/worker/complete'&&req.method==='POST'){if((req.headers['x-worker-secret']||'')!==(process.env.CODEARENA_WORKER_SECRET||'change-me-in-production'))throw Object.assign(new Error('Forbidden'),{status:403});const b=await body(req);const row=await stmt('SELECT s.*,p.title,p.points,p.subject_id FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.id=?').get(b.id);if(!row)throw Object.assign(new Error('Submission not found'),{status:404});const marks=Number(b.marks||0);await stmt('UPDATE submissions SET verdict=?,passed=?,total=?,runtime_ms=?,memory_mb=?,marks=?,queue_status=\'COMPLETED\',queue_started_at=NULL WHERE id=?').run(b.verdict,b.passed||0,b.total||0,b.runtimeMs||0,b.memoryMb||0,marks,b.id);const subjectCode=(await stmt('SELECT code FROM subjects WHERE id=?').get(row.subject_id))?.code||'';const existingGrade=await stmt('SELECT id FROM gradebook WHERE user_id=? AND assessment_type=? AND assessment_id=?').get(row.user_id,'CODEARENA',row.problem_id);if(existingGrade)await stmt('UPDATE gradebook SET marks=?,max_marks=?,updated_at=? WHERE id=? AND locked=0').run(marks,row.points,now(),existingGrade.id);else await stmt('INSERT INTO gradebook VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),row.user_id,subjectCode,'CODEARENA',row.problem_id,marks,row.points,0,0,now());await notify(row.user_id,'Submission evaluated',`${row.title}: ${b.verdict} (${marks}/${row.points})`,b.verdict==='ACCEPTED'?'SUCCESS':'WARNING');await audit(row.user_id,'SUBMIT','SUBMISSION',b.id,{verdict:b.verdict,passed:b.passed,total:b.total,worker:'external'});void triggerAutomatedPlagiarismAudit(b.id);return ok(res,{ok:true});}
    if(p==='/api/codearena/workers'&&req.method==='GET'){await auth(req,['FACULTY','SUPER_ADMIN','COORDINATOR']);const workers=await getActiveWorkers(REDIS_URLS);return ok(res,workers);}
    if(p==='/api/code/session/start'&&req.method==='POST'){
      const user=await auth(req); const b=await body(req);
      const sessionId=await startInteractiveDocker(b.language,b.code,b.stdin||'');
      const session=interactiveSessions.get(sessionId); if(session)session.userId=user.sub;
      await audit(user.sub,'START','CODE_SESSION',sessionId,{language:b.language});
      return ok(res,{sessionId});
    }
    if(p==='/api/code/session/input'&&req.method==='POST'){
      const user=await auth(req); const b=await body(req); const session=interactiveSessions.get(b.id);
      if(!session||session.userId!==user.sub)throw Object.assign(new Error('Interactive session not found'),{status:404});
      if(session.child.stdin.destroyed)throw Object.assign(new Error('Interactive session stdin is closed'),{status:409});
      session.child.stdin.write(String(b.input||''));
      return ok(res,{ok:true});
    }
    if(p==='/api/code/session/kill'&&req.method==='POST'){
      const user=await auth(req); const b=await body(req); const session=interactiveSessions.get(b.id);
      if(!session||session.userId!==user.sub)throw Object.assign(new Error('Interactive session not found'),{status:404});
      session.child.kill('SIGKILL'); return ok(res,{ok:true});
    }
    if(p==='/api/code/session/stream'&&req.method==='GET'){
      const token=u.searchParams.get('access_token')||''; const streamUser=verifyToken(token);
      const id=u.searchParams.get('id'); const session=interactiveSessions.get(id);
      if(!streamUser||!session||session.userId!==streamUser.sub)throw Object.assign(new Error('Interactive session not found'),{status:404});
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','Access-Control-Allow-Origin':corsOrigin});
      session.subscribers.add(res); res.write(`data: ${JSON.stringify({type:'ready'})}\n\n`);
      if (session.buffer) { for (const msg of session.buffer) { try { res.write(msg); } catch {} } }
      req.on('close',()=>session.subscribers.delete(res)); return;
    }
    if(p==='/api/codearena/stream-token'&&req.method==='POST'){const user=await auth(req);const bodyToken=signToken({sub:user.sub,name:user.name,role:user.role,usn:user.usn,scope:'stream'},60*1000);return ok(res,{token:bodyToken,expiresInSeconds:60});}
    if(p==='/api/codearena/stream'){const streamToken=u.searchParams.get('access_token')||'';const streamUser=verifyToken(streamToken);if(!streamUser||streamUser.scope!=='stream')throw Object.assign(new Error('Stream authentication required'),{status:401});const user=streamUser;res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','Access-Control-Allow-Origin':corsOrigin});res.write(`event: ready\ndata: ${JSON.stringify({user:user.sub,time:now()})}\n\n`);const timer=setInterval(async()=>{res.write(`event: heartbeat\ndata: ${JSON.stringify({queue:{pending:queue.pending.length,running:queue.running,redisPending:await redisQueueLength()},time:now()})}\n\n`);},5000);req.on('close',()=>clearInterval(timer));return;}
    if(p==='/api/codearena/system-errors'&&req.method==='GET'){await auth(req,['SUPER_ADMIN','COORDINATOR']);return ok(res,await stmt('SELECT * FROM system_errors ORDER BY created_at DESC LIMIT 500').all());}
    if(p.match(/^\/api\/codearena\/system-errors\/[^/]+\/resolve$/)&&req.method==='POST'){const user=await auth(req,['SUPER_ADMIN','COORDINATOR']);const id=p.split('/')[4];await stmt('UPDATE system_errors SET resolved=1,resolved_by=?,resolved_at=? WHERE id=?').run(user.sub,now(),id);return ok(res,{ok:true});}
    if(p==='/api/codearena/health/summary'){await auth(req,['FACULTY','SUPER_ADMIN','LAB_INSTRUCTOR']);const offline=await stmt("SELECT * FROM stations WHERE last_heartbeat<datetime('now','-30 seconds') AND status NOT IN ('MAINTENANCE','OFFLINE')").all();for(const s of offline)await stmt('UPDATE stations SET status=\'OFFLINE\' WHERE id=?').run(s.id);return ok(res,{offlineStations:offline.map(s=>s.id),tickets:Number((await stmt("SELECT COUNT(*) c FROM tickets WHERE status NOT IN ('RESOLVED','CLOSED')").get()).c)});}
    return fail(res,Object.assign(new Error('Not found'),{status:404}));
  }catch(e){void logSystemError(e,req);return fail(res,e);}
}

setInterval(async ()=>{try{
  const cutoff=new Date(Date.now()-15*60*1000).toISOString();
  const stale=await stmt("SELECT id FROM submissions WHERE queue_status='RUNNING' AND queue_started_at IS NOT NULL AND queue_started_at<?").all(cutoff);
  for(const r of stale){await stmt("UPDATE submissions SET queue_status='QUEUED',queue_started_at=NULL,verdict='PENDING' WHERE id=? AND queue_status='RUNNING'").run(r.id);if(process.env.CODEARENA_EXTERNAL_WORKER==='1') void enqueueExternalSubmission(r.id).catch(()=>{});}
}catch{}} ,30000);
setInterval(async ()=>{try{const rows=await stmt("SELECT id FROM stations WHERE last_heartbeat < datetime('now','-30 seconds') AND status NOT IN ('MAINTENANCE','OFFLINE')").all();for(const r of rows)await stmt("UPDATE stations SET status='OFFLINE' WHERE id=?").run(r.id);}catch{}},10000);
const startServer = async () => {
  const selectedPort = configuredPort ? Number(configuredPort) : await resolvePort(PORT);
  const server = http.createServer(handle);
  initTelemetryWebSocket(server, {
    db,
    verifyToken,
    getAllStations: () => stmt('SELECT id,station_number,ip_address,row_name,os,cpu_cores,ram_gb,gpu_model,sandbox_runtime,status,cpu_usage_pct,ram_usage_pct,student_usn,student_name,subject_code,language,current_problem_title,session_minutes,active_minutes,idle_minutes,total_submissions,accepted_submissions,last_heartbeat,incident_notes,hardware_json FROM stations ORDER BY station_number').all(),
    getActiveSessions: () => listCombinedActiveStudentSessions(),
    updateHeartbeat: async (stationId, b) => {
      await stmt('UPDATE stations SET status=?,ip_address=?,cpu_usage_pct=?,ram_usage_pct=?,student_usn=?,student_name=?,subject_code=?,language=?,current_problem_title=?,session_minutes=?,active_minutes=?,idle_minutes=?,total_submissions=?,accepted_submissions=?,last_heartbeat=?,hardware_json=? WHERE id=?').run(b.status||'OPERATIONAL',b.ipAddress||'',b.cpuUsagePct||0,b.ramUsagePct||0,b.studentUsn||null,b.studentName||null,b.subjectCode||null,b.language||null,b.currentProblemTitle||null,b.sessionMinutes||0,b.activeMinutes||0,b.idleMinutes||0,b.totalSubmissions||0,b.acceptedSubmissions||0,now(),JSON.stringify(b.hardware||{}),stationId);
      return stmt('SELECT * FROM stations WHERE id=?').get(stationId);
    },
    ackCommand: async (stationId, commandId, status, result) => {
      await stmt('UPDATE station_commands SET status=?,acknowledged_at=?,result=? WHERE id=? AND station_id=?').run(status==='SUCCESS'?'COMPLETED':'FAILED',now(),result||'',commandId,stationId);
      if(status==='SUCCESS') await stmt('UPDATE stations SET status=? WHERE id=?').run('OPERATIONAL',stationId);
    }
  });
  server.listen(selectedPort, HOST, () => console.log(`CodeArena API listening on http://${HOST}:${selectedPort} with real-time WebSocket telemetry`));
};

void startServer();
