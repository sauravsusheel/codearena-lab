import React, { useState, useEffect } from 'react';
import { FileText, Brain, CheckCircle, XCircle, Plus, Trash2, Save, AlertTriangle } from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';

interface Course {
  id: string;
  code: string;
  title: string;
  language: string;
}

interface TestCase {
  input_data: string;
  expected_output: string;
  is_hidden: boolean;
  marks_weight: number;
}

interface Assessment {
  course_id: string;
  title: string;
  assessment_type: 'LAB_TEST' | 'ASSIGNMENT';
  creation_mode: 'MANUAL' | 'AI_TOPIC';
  topic_tags?: string;
  problem_statement: string;
  starter_code: string;
  total_marks: number;
  logic_weight_pct: number;
  quality_weight_pct: number;
  duration_minutes: number;
  strict_tab_lock: boolean;
  test_cases: TestCase[];
}

interface AIGenerationParams {
  course_id: string;
  topic: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  language: string;
  total_marks: number;
  num_test_cases: number;
}

export const SmartLMSAssessmentStudio: React.FC<{ initialMode?: 'MANUAL' | 'AI_TOPIC' }> = ({ initialMode = 'MANUAL' }) => {
  const [mode, setMode] = useState<'MANUAL' | 'AI_TOPIC'>(initialMode);
  const [courses, setCourses] = useState<Course[]>([]);
  const [assessment, setAssessment] = useState<Assessment>({
    course_id: '',
    title: '',
    assessment_type: 'LAB_TEST',
    creation_mode: 'MANUAL',
    problem_statement: '',
    starter_code: '',
    total_marks: 100,
    logic_weight_pct: 70,
    quality_weight_pct: 30,
    duration_minutes: 60,
    strict_tab_lock: true,
    test_cases: []
  });

  const [aiParams, setAIParams] = useState<AIGenerationParams>({
    course_id: '',
    topic: '',
    difficulty: 'MEDIUM',
    language: 'python',
    total_marks: 100,
    num_test_cases: 5
  });

  const [generating, setGenerating] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<'PENDING' | 'VERIFIED' | 'FAILED' | null>(null);

  useEffect(() => {
    // Fetch faculty's assigned Smart LMS courses
    codeArenaApi.smartCourses()
      .then(data => setCourses(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, []);

  const addTestCase = () => {
    setAssessment(prev => ({
      ...prev,
      test_cases: [...prev.test_cases, {
        input_data: '',
        expected_output: '',
        is_hidden: true,
        marks_weight: 1
      }]
    }));
  };

  const removeTestCase = (index: number) => {
    setAssessment(prev => ({
      ...prev,
      test_cases: prev.test_cases.filter((_, i) => i !== index)
    }));
  };

  const updateTestCase = (index: number, field: keyof TestCase, value: any) => {
    setAssessment(prev => ({
      ...prev,
      test_cases: prev.test_cases.map((tc, i) => 
        i === index ? { ...tc, [field]: value } : tc
      )
    }));
  };

  const generateAIProblem = async () => {
    if (!aiParams.course_id || !aiParams.topic) {
      alert('Please select a course and enter a topic');
      return;
    }

    setGenerating(true);
    setVerificationStatus('PENDING');

    try {
      const result = await codeArenaApi.smartGenerateAssessmentAI(aiParams);

      // Populate assessment from AI-generated draft
      setAssessment({
        course_id: aiParams.course_id,
        title: result.draft.title,
        assessment_type: 'LAB_TEST',
        creation_mode: 'AI_TOPIC',
        topic_tags: aiParams.topic,
        problem_statement: result.draft.problem_statement,
        starter_code: result.draft.starter_code,
        total_marks: aiParams.total_marks,
        logic_weight_pct: 70,
        quality_weight_pct: 30,
        duration_minutes: 60,
        strict_tab_lock: true,
        test_cases: result.draft.test_cases || []
      });

      setVerificationStatus(result.verification_status === 'VERIFIED' ? 'VERIFIED' : 'PENDING');
      setMode('MANUAL'); // Switch to manual mode for review
    } catch (error: any) {
      console.error('AI generation error:', error);
      alert(error.message || 'Failed to generate AI problem');
      setVerificationStatus('FAILED');
    } finally {
      setGenerating(false);
    }
  };

  const saveAssessment = async () => {
    if (assessment.logic_weight_pct + assessment.quality_weight_pct !== 100) {
      alert('Logic and Quality weights must sum to 100%');
      return;
    }

    if (!assessment.course_id || !assessment.title || !assessment.problem_statement) {
      alert('Please fill in all required fields');
      return;
    }

    if (assessment.test_cases.length === 0) {
      alert('Please add at least one test case');
      return;
    }

    try {
      await codeArenaApi.smartCreateAssessment(assessment);

      alert('Assessment created and published successfully!');
      
      // Reset form
      setAssessment({
        course_id: '',
        title: '',
        assessment_type: 'LAB_TEST',
        creation_mode: 'MANUAL',
        problem_statement: '',
        starter_code: '',
        total_marks: 100,
        logic_weight_pct: 70,
        quality_weight_pct: 30,
        duration_minutes: 60,
        strict_tab_lock: true,
        test_cases: []
      });
      setVerificationStatus(null);
    } catch (error: any) {
      console.error('Save error:', error);
      alert(error.message || 'Failed to save assessment');
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-lg p-6 space-y-6">
      <div className="flex items-center justify-between border-b pb-4">
        <h3 className="text-2xl font-bold text-gray-800">Faculty Assessment Studio</h3>
        
        {/* Mode Toggle */}
        <div className="flex gap-2">
          <button
            onClick={() => setMode('MANUAL')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-semibold transition ${
              mode === 'MANUAL' 
                ? 'bg-blue-600 text-white' 
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <FileText size={18} />
            Manual Entry
          </button>
          <button
            onClick={() => setMode('AI_TOPIC')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-semibold transition ${
              mode === 'AI_TOPIC' 
                ? 'bg-purple-600 text-white' 
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <Brain size={18} />
            AI Generator
          </button>
        </div>
      </div>

      {mode === 'AI_TOPIC' && (
        <div className="bg-purple-50 rounded-lg p-6 space-y-4">
          <h4 className="font-bold text-lg text-purple-900 flex items-center gap-2">
            <Brain size={20} />
            AI Topic-Wise Problem Generator
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Course</label>
              <select
                value={aiParams.course_id}
                onChange={(e) => setAIParams({ ...aiParams, course_id: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              >
                <option value="">Select Course</option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>{c.code} - {c.title}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Topic</label>
              <input
                type="text"
                value={aiParams.topic}
                onChange={(e) => setAIParams({ ...aiParams, topic: e.target.value })}
                placeholder="e.g., Dynamic Programming, Recursion"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Difficulty</label>
              <select
                value={aiParams.difficulty}
                onChange={(e) => setAIParams({ ...aiParams, difficulty: e.target.value as any })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Total Marks</label>
              <input
                type="number"
                value={aiParams.total_marks}
                onChange={(e) => setAIParams({ ...aiParams, total_marks: parseInt(e.target.value) })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Test Cases</label>
              <input
                type="number"
                value={aiParams.num_test_cases}
                onChange={(e) => setAIParams({ ...aiParams, num_test_cases: parseInt(e.target.value) })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <button
            onClick={generateAIProblem}
            disabled={generating}
            className="w-full bg-purple-600 text-white font-bold py-3 rounded-lg hover:bg-purple-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {generating ? (
              <>Generating AI Problem...</>
            ) : (
              <>
                <Brain size={20} />
                Generate & Verify Problem
              </>
            )}
          </button>

          {verificationStatus && (
            <div className={`flex items-center gap-2 p-3 rounded-lg ${
              verificationStatus === 'VERIFIED' ? 'bg-green-100 text-green-800' :
              verificationStatus === 'FAILED' ? 'bg-red-100 text-red-800' :
              'bg-yellow-100 text-yellow-800'
            }`}>
              {verificationStatus === 'VERIFIED' ? <CheckCircle size={20} /> : 
               verificationStatus === 'FAILED' ? <XCircle size={20} /> :
               <AlertTriangle size={20} />}
              <span className="font-semibold">
                {verificationStatus === 'VERIFIED' ? 'Problem verified successfully! Review and publish below.' :
                 verificationStatus === 'FAILED' ? 'Verification failed. Please regenerate or edit manually.' :
                 'Verification pending - manual review required'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Manual Assessment Form */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Course *</label>
            <select
              value={assessment.course_id}
              onChange={(e) => setAssessment({ ...assessment, course_id: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            >
              <option value="">Select Course</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.code} - {c.title}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Assessment Title *</label>
            <input
              type="text"
              value={assessment.title}
              onChange={(e) => setAssessment({ ...assessment, title: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
              placeholder="e.g., Lab Test 1 - Sorting Algorithms"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Type</label>
            <select
              value={assessment.assessment_type}
              onChange={(e) => setAssessment({ ...assessment, assessment_type: e.target.value as any })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            >
              <option value="LAB_TEST">Lab Test</option>
              <option value="ASSIGNMENT">Assignment</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Duration (minutes)</label>
            <input
              type="number"
              value={assessment.duration_minutes}
              onChange={(e) => setAssessment({ ...assessment, duration_minutes: parseInt(e.target.value) })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
        </div>

        {/* Mark Distribution */}
        <div className="bg-gray-50 rounded-lg p-4">
          <h4 className="font-bold text-gray-800 mb-3">Mark Distribution</h4>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Total Marks</label>
              <input
                type="number"
                value={assessment.total_marks}
                onChange={(e) => setAssessment({ ...assessment, total_marks: parseInt(e.target.value) })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Logic Weight (%)</label>
              <input
                type="number"
                value={assessment.logic_weight_pct}
                onChange={(e) => setAssessment({ ...assessment, logic_weight_pct: parseInt(e.target.value) })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Quality Weight (%)</label>
              <input
                type="number"
                value={assessment.quality_weight_pct}
                onChange={(e) => setAssessment({ ...assessment, quality_weight_pct: parseInt(e.target.value) })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>
          {assessment.logic_weight_pct + assessment.quality_weight_pct !== 100 && (
            <p className="text-red-600 text-sm mt-2">⚠ Weights must sum to 100%</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Problem Statement * (Markdown supported)</label>
          <textarea
            value={assessment.problem_statement}
            onChange={(e) => setAssessment({ ...assessment, problem_statement: e.target.value })}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 h-32"
            placeholder="## Problem Description&#10;Write your problem statement here..."
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Starter Code</label>
          <textarea
            value={assessment.starter_code}
            onChange={(e) => setAssessment({ ...assessment, starter_code: e.target.value })}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 h-24 font-mono text-sm"
            placeholder="def solve():&#10;    # Your solution here&#10;    pass"
          />
        </div>

        {/* Test Cases */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-bold text-gray-800">Test Cases</h4>
            <button
              onClick={addTestCase}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition"
            >
              <Plus size={16} />
              Add Test Case
            </button>
          </div>

          {assessment.test_cases.map((tc, idx) => (
            <div key={idx} className="border border-gray-300 rounded-lg p-4 mb-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gray-700">Test Case #{idx + 1}</span>
                <button
                  onClick={() => removeTestCase(idx)}
                  className="text-red-600 hover:text-red-800"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Input</label>
                  <textarea
                    value={tc.input_data}
                    onChange={(e) => updateTestCase(idx, 'input_data', e.target.value)}
                    className="w-full border border-gray-300 rounded px-2 py-1 text-sm font-mono"
                    rows={2}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Expected Output</label>
                  <textarea
                    value={tc.expected_output}
                    onChange={(e) => updateTestCase(idx, 'expected_output', e.target.value)}
                    className="w-full border border-gray-300 rounded px-2 py-1 text-sm font-mono"
                    rows={2}
                  />
                </div>
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={tc.is_hidden}
                    onChange={(e) => updateTestCase(idx, 'is_hidden', e.target.checked)}
                  />
                  <span className="text-sm text-gray-700">Hidden</span>
                </label>
                <div>
                  <label className="text-xs font-semibold text-gray-600 mr-2">Weight:</label>
                  <input
                    type="number"
                    value={tc.marks_weight}
                    onChange={(e) => updateTestCase(idx, 'marks_weight', parseInt(e.target.value))}
                    className="w-20 border border-gray-300 rounded px-2 py-1 text-sm"
                    min="1"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={assessment.strict_tab_lock}
            onChange={(e) => setAssessment({ ...assessment, strict_tab_lock: e.target.checked })}
            id="strict-lock"
          />
          <label htmlFor="strict-lock" className="text-sm text-gray-700">
            Enable Strict Tab-Lock Proctoring (zero-tolerance termination)
          </label>
        </div>

        <button
          onClick={saveAssessment}
          className="w-full bg-green-600 text-white font-bold py-3 rounded-lg hover:bg-green-700 transition flex items-center justify-center gap-2"
        >
          <Save size={20} />
          Save & Publish Assessment
        </button>
      </div>
    </div>
  );
};
