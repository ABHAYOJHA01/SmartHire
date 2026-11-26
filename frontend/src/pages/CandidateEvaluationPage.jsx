import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Download,
  FileText,
  FolderGit2,
  Loader2,
  Play,
  Quote,
} from 'lucide-react';
import {
  downloadApplicationResume,
  getCandidateEvaluation,
  startCandidateEvaluation,
} from '../services/applicationService';
import StatusBadge from '../components/StatusBadge';

export default function CandidateEvaluationPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadEvaluation = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getCandidateEvaluation(id);
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load candidate evaluation.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadEvaluation();
  }, [loadEvaluation]);

  const handleRunEvaluation = async () => {
    setTriggering(true);
    setError('');
    setNotice('');
    try {
      await startCandidateEvaluation(id);
      setNotice('LangGraph evaluation queued. Refreshing status...');
      setTimeout(() => {
        loadEvaluation();
      }, 1500);
    } catch (err) {
      setError(err.message || 'Failed to start evaluation.');
    } finally {
      setTriggering(false);
    }
  };

  const handleDownloadResume = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      await downloadApplicationResume(id, data.resume?.originalName || 'resume.pdf');
    } catch (err) {
      setError(err.message || 'Unable to download resume.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Loading candidate evaluation...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        <p className="font-semibold">{error}</p>
        <Link to="/dashboard/evaluations" className="mt-3 inline-block text-sm underline">
          Back to Evaluations
        </Link>
      </div>
    );
  }

  const evalResult = data.evaluationResult || {};
  const profile = data.extractedProfile || {};
  const weightMap = new Map(
    (data.job?.skillWeights || []).map((sw) => [sw.skill.toLowerCase(), sw.weight])
  );

  const statusTone =
    data.evaluationStatus === 'completed'
      ? 'ok'
      : data.evaluationStatus === 'failed'
        ? 'failed'
        : 'degraded';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to={
              data.job?._id
                ? `/dashboard/evaluations?jobId=${data.job._id}`
                : '/dashboard/evaluations'
            }
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Evaluation Ranking
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-slate-900">
              {data.candidateDetails?.fullName}
            </h2>
            <StatusBadge status={statusTone} label={`Eval: ${data.evaluationStatus}`} />
            <StatusBadge
              status={data.applicationStatus === 'shortlisted' ? 'ok' : 'degraded'}
              label={data.applicationStatus}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Application ID: <code className="rounded bg-slate-100 px-1.5 py-0.5">{data.applicationId}</code>{' '}
            · Role: <strong>{data.job?.title || '—'}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadResume}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            <FileText className="h-4 w-4 text-indigo-600" />
            Resume
          </button>

          <button
            type="button"
            disabled={triggering}
            onClick={handleRunEvaluation}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {triggering ? 'Queuing...' : 'Run LangGraph Evaluation'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
          {notice}
        </div>
      )}

      {/* Overall Score & Contact Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Overall Weighted Score
          </p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {typeof evalResult.finalScore === 'number' ? `${evalResult.finalScore} / 100` : '—'}
          </p>
          {evalResult.manualReviewRequired && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {evalResult.manualReviewReason || 'Manual review required.'}
            </p>
          )}
          {evalResult.error && (
            <p className="mt-2 text-xs text-rose-600">{evalResult.error}</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Candidate Contact
          </p>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {data.candidateDetails?.email}
          </p>
          <p className="mt-1 text-xs text-slate-600">{data.candidateDetails?.phone}</p>
          <p className="mt-2 text-xs text-slate-400">
            Submitted: {new Date(data.submittedAt).toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Required Skills ({data.job?.requiredSkills?.length || 0})
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {data.job?.skillWeights?.map((sw) => (
              <span
                key={sw.skill}
                className="rounded-lg border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
              >
                {sw.skill} ({sw.weight}%)
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Skill-by-Skill Evaluation & Evidence Verification */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Skill-Wise Evaluation &amp; Verifiable Resume Evidence
            </h3>
            <p className="text-xs text-slate-500">
              Compare AI findings directly against extracted resume excerpts and page/section
              citations.
            </p>
          </div>
          {evalResult.evaluatedAt && (
            <span className="text-xs text-slate-400">
              Evaluated: {new Date(evalResult.evaluatedAt).toLocaleString()}
            </span>
          )}
        </div>

        {!evalResult.skillEvaluation?.length ? (
          <p className="mt-4 text-sm text-slate-500">
            Skill evaluation details are not available yet. Click &ldquo;Run LangGraph
            Evaluation&rdquo; to evaluate this candidate.
          </p>
        ) : (
          <div className="mt-5 grid gap-4">
            {evalResult.skillEvaluation.map((item) => {
              const weight = weightMap.get((item.skill || '').toLowerCase());
              const skillTone =
                item.status === 'demonstrated'
                  ? 'ok'
                  : item.status === 'not_found'
                    ? 'failed'
                    : 'degraded';

              return (
                <div
                  key={item.skill}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-base font-bold text-slate-900">{item.skill}</h4>
                      {weight !== undefined && (
                        <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          Weight: {weight}%
                        </span>
                      )}
                      <StatusBadge status={skillTone} label={item.status} />
                    </div>

                    <div className="text-right">
                      <span className="text-sm font-bold text-slate-900">
                        Skill Score: {item.score !== null && item.score !== undefined ? item.score : 'Manual Review'}
                      </span>
                      {typeof item.weightedContribution === 'number' && (
                        <p className="text-xs text-slate-500">
                          Weighted Contribution: +{item.weightedContribution}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Evidence Box */}
                  <div className="mt-3 rounded-xl border border-indigo-100 bg-white p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
                      <span className="flex items-center gap-1.5">
                        <Quote className="h-3.5 w-3.5" />
                        Resume Evidence
                      </span>
                      {item.source?.page ? (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px]">
                          Page {item.source.page}
                          {item.source.section ? ` · Section: ${item.source.section}` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">No source page</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-slate-800">{item.evidence}</p>
                  </div>

                  {/* AI Explanation */}
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    <strong>AI Explanation:</strong> {item.reason}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Extracted Candidate Profile */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          Extracted Candidate Profile
        </h3>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" />
              Skills
            </h4>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile.skills?.length ? (
                profile.skills.map((s) => (
                  <span
                    key={s}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                  >
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-400">None extracted</span>
              )}
            </div>
          </div>

          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Award className="h-3.5 w-3.5 text-indigo-600" />
              Certifications
            </h4>
            <ul className="mt-2 space-y-1 text-xs text-slate-700">
              {profile.certifications?.length ? (
                profile.certifications.map((c, idx) => <li key={idx}>• {c}</li>)
              ) : (
                <li className="text-slate-400">None extracted</li>
              )}
            </ul>
          </div>

          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
              Experience
            </h4>
            <ul className="mt-2 space-y-2 text-xs text-slate-700">
              {profile.experience?.length ? (
                profile.experience.map((exp, idx) => (
                  <li key={idx} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-900">
                      {exp.role} {exp.company ? `@ ${exp.company}` : ''}
                    </p>
                    {exp.duration && <p className="text-slate-500">{exp.duration}</p>}
                  </li>
                ))
              ) : (
                <li className="text-slate-400">None extracted</li>
              )}
            </ul>
          </div>

          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <FolderGit2 className="h-3.5 w-3.5 text-indigo-600" />
              Projects &amp; Education
            </h4>
            <ul className="mt-2 space-y-2 text-xs text-slate-700">
              {profile.projects?.map((proj, idx) => (
                <li key={`p-${idx}`} className="rounded-lg bg-slate-50 p-2.5">
                  <p className="font-semibold text-slate-900">{proj.name}</p>
                  {proj.description && <p className="text-slate-600">{proj.description}</p>}
                </li>
              ))}
              {profile.education?.map((edu, idx) => (
                <li key={`e-${idx}`} className="flex items-start gap-1.5 rounded-lg bg-slate-50 p-2.5">
                  <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  <span>
                    {edu.degree} {edu.field} — {edu.institution} {edu.year ? `(${edu.year})` : ''}
                  </span>
                </li>
              ))}
              {!profile.projects?.length && !profile.education?.length && (
                <li className="text-slate-400">None extracted</li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
