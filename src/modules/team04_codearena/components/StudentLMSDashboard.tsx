import React, { useState, useEffect } from 'react';
import { BookOpen, Play, Trophy, AlertCircle, Clock, FileText } from 'lucide-react';
import { codeArenaApi } from '../services/codeArenaApi';

interface Course {
  id: string;
  code: string;
  title: string;
  language: string;
  semester: string;
  status: string;
  enrolled_at: string;
  assessment_count: number;
}

interface Assessment {
  id: string;
  title: string;
  assessment_type: string;
  total_marks: number;
  duration_minutes: number;
  strict_tab_lock: boolean;
  is_published: boolean;
}

interface Grade {
  id: string;
  assessment_id: string;
  auto_logic_marks: number;
  auto_quality_marks: number;
  final_marks: number;
  faculty_override_marks?: number;
  re_eval_requested: boolean;
}

export const StudentLMSDashboard: React.FC<{ onStartAttempt?: (attemptId: string) => void }> = ({ onStartAttempt }) => {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadCourses();
  }, []);

  const loadCourses = async () => {
    try {
      const data = await codeArenaApi.smartStudentCourses();
      setCourses(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to load courses:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="bg-white rounded-xl shadow-lg p-6">
        <h2 className="text-2xl font-bold text-gray-800 mb-2 flex items-center gap-2">
          <BookOpen size={24} />
          My Courses
        </h2>
        <p className="text-sm text-gray-600 mb-6">
          View enrolled courses and take published assessments
        </p>

        {courses.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <BookOpen size={48} className="mx-auto mb-4 opacity-30" />
            <p>No courses enrolled yet. Contact your faculty to enroll in courses.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {courses.map(course => (
              <CourseCard key={course.id} course={course} onStartAttempt={onStartAttempt} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const CourseCard: React.FC<{ course: Course; onStartAttempt?: (attemptId: string) => void }> = ({ course, onStartAttempt }) => {
  const [expanded, setExpanded] = useState(false);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAssessments = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }

    setLoading(true);
    try {
      const data = await codeArenaApi.smartCourseAssessments(course.id);
      setAssessments(Array.isArray(data) ? data : []);
      setExpanded(true);
    } catch (error) {
      console.error('Failed to load assessments:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition">
      <div className="mb-3">
        <div className="flex items-center justify-between mb-2">
          <span className="inline-block px-3 py-1 bg-blue-100 text-blue-800 text-xs font-bold rounded-full">
            {course.code}
          </span>
          <span className="text-xs text-gray-500">{course.language.toUpperCase()}</span>
        </div>
        <h3 className="font-bold text-gray-800 text-lg mb-1">{course.title}</h3>
        <p className="text-xs text-gray-500">
          Enrolled: {new Date(course.enrolled_at).toLocaleDateString()}
        </p>
      </div>

      <div className="flex items-center justify-between text-sm text-gray-600 mb-3">
        <span>{course.assessment_count} assessments</span>
        <span className="flex items-center gap-1">
          <Trophy size={14} className="text-yellow-500" />
          Semester {course.semester}
        </span>
      </div>

      <button
        onClick={loadAssessments}
        className="w-full bg-blue-600 text-white font-semibold py-2 rounded-lg hover:bg-blue-700 transition"
      >
        {loading ? 'Loading...' : expanded ? 'Hide Assessments' : 'View Assessments'}
      </button>

      {expanded && (
        <div className="mt-4 space-y-2">
          {assessments.length === 0 ? (
            <p className="text-center text-sm text-gray-500 py-4">
              No published assessments yet
            </p>
          ) : (
            assessments.map(asmt => (
              <AssessmentItem key={asmt.id} assessment={asmt} courseId={course.id} onStartAttempt={onStartAttempt} />
            ))
          )}
        </div>
      )}
    </div>
  );
};

const AssessmentItem: React.FC<{ assessment: Assessment; courseId: string; onStartAttempt?: (attemptId: string) => void }> = ({ assessment, onStartAttempt }) => {
  const startAssessment = async () => {
    if (!confirm(`Start "${assessment.title}"?\n\n⚠ This assessment is proctored. Tab switching will terminate your attempt.`)) {
      return;
    }

    try {
      const result = await codeArenaApi.smartStartAssessment(assessment.id);

      // Navigate to proctored IDE
      if (onStartAttempt) {
        onStartAttempt(result.attempt_id);
      } else {
        window.location.href = `/codearena/assessment/${result.attempt_id}`;
      }
    } catch (error: any) {
      alert(error.message || 'Failed to start assessment');
    }
  };

  return (
    <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
      <div className="flex items-start justify-between mb-2">
        <div>
          <h4 className="font-semibold text-gray-800 text-sm">{assessment.title}</h4>
          <div className="flex items-center gap-3 text-xs text-gray-600 mt-1">
            <span className="flex items-center gap-1">
              <Clock size={12} />
              {assessment.duration_minutes} min
            </span>
            <span className="flex items-center gap-1">
              <Trophy size={12} />
              {assessment.total_marks} marks
            </span>
          </div>
        </div>
        
        {assessment.strict_tab_lock && (
          <div className="bg-red-100 text-red-800 text-xs px-2 py-1 rounded flex items-center gap-1">
            <AlertCircle size={12} />
            Proctored
          </div>
        )}
      </div>

      <button
        onClick={startAssessment}
        className="w-full bg-green-600 text-white font-semibold py-2 rounded-lg hover:bg-green-700 transition text-sm flex items-center justify-center gap-2"
      >
        <Play size={16} />
        Take Assessment
      </button>
    </div>
  );
};

export const StudentGradesView: React.FC = () => {
  const [grades, setGrades] = useState<any[]>([]);

  const loadGrades = () => {
    codeArenaApi.smartStudentGrades()
      .then(data => setGrades(Array.isArray(data) ? data : []))
      .catch(console.error);
  };

  useEffect(() => {
    loadGrades();
  }, []);

  const requestReEval = async (gradeId: string) => {
    const note = prompt('Explain why you believe this grade should be reviewed (minimum 20 characters):');
    
    if (!note || note.length < 20) {
      alert('Please provide a detailed explanation (at least 20 characters)');
      return;
    }

    try {
      await codeArenaApi.smartDisputeGrade(gradeId, note);

      alert('Re-evaluation request submitted successfully');
      loadGrades();
    } catch (error: any) {
      alert(error.message || 'Failed to submit request');
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-lg p-6">
      <h3 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <FileText size={24} />
        My Grades
      </h3>

      {grades.length === 0 ? (
        <p className="text-center text-gray-500 py-8">No grades available yet</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-100">
              <tr>
                <th className="text-left p-3 text-sm font-semibold text-gray-700">Assessment</th>
                <th className="text-center p-3 text-sm font-semibold text-gray-700">Logic Marks</th>
                <th className="text-center p-3 text-sm font-semibold text-gray-700">Quality Marks</th>
                <th className="text-center p-3 text-sm font-semibold text-gray-700">Final Marks</th>
                <th className="text-center p-3 text-sm font-semibold text-gray-700">Action</th>
              </tr>
            </thead>
            <tbody>
              {grades.map((grade, idx) => (
                <tr key={grade.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="p-3 text-sm">{grade.assessment_title || grade.assessment_id}</td>
                  <td className="p-3 text-sm text-center">{grade.auto_logic_marks?.toFixed(2)}</td>
                  <td className="p-3 text-sm text-center">{grade.auto_quality_marks?.toFixed(2)}</td>
                  <td className="p-3 text-sm text-center font-bold">
                    {grade.final_marks?.toFixed(2)}
                    {grade.faculty_override_marks !== null && (
                      <span className="ml-2 text-xs text-orange-600">(Overridden)</span>
                    )}
                  </td>
                  <td className="p-3 text-center">
                    {grade.re_eval_requested ? (
                      <span className="text-xs text-yellow-600 font-semibold">Pending Review</span>
                    ) : (
                      <button
                        onClick={() => requestReEval(grade.id)}
                        className="text-xs text-blue-600 hover:underline font-semibold"
                      >
                        Request Review
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
