import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Users,
  XCircle,
} from 'lucide-react';
import { closeJob, getJobById, publishJob } from '../services/jobService';
import { downloadApplicationResume, getApplicationsByJob } from '../services/applicationService';
import StatusBadge from '../components/StatusBadge';

export default function JobDetailsPage() {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [jobData, appsData] = await Promise.all([
          getJobById(id),
          getApplicationsByJob(id).catch(() => []),
        ]);
        if (active) {
          setJob(jobData);
          setApplications(appsData);
        }
      } catch (err) {
        if (active) setError(err.message || 'Unable to load job details.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [id]);

  const handlePublish = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await publishJob(id);
      setJob((prev) => ({ ...updated, applicationCount: prev?.applicationCount ?? applications.length }));
    } catch (err) {
      setError(err.message || 'Failed to publish job.');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await closeJob(id);
      setJob((prev) => ({ ...updated, applicationCount: prev?.applicationCount ?? applications.length }));
    } catch (err) {
      setError(err.message || 'Failed to close job.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = () => {
    if (!job?.slug) return;
    const applyUrl = `${window.location.origin}/apply/${job.slug}`;
    navigator.clipboard?.writeText(applyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadResume = async (app) => {
    setDownloadingId(app._id);
    try {
      await downloadApplicationResume(app._id, app.resume?.originalName || 'resume.pdf');
    } catch (err) {
      setError(err.message || 'Unable to download resume.');
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Loading job details...
      </div>
    );
  }

  if (error && !job) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        <p className="font-semibold">{error}</p>
        <Link to="/dashboard/jobs" className="mt-3 inline-block text-sm font-semibold underline">
          Return to Job Postings
        </Link>
      </div>
    );
  }

  const statusTone =
    job.status === 'published' ? 'ok' : job.status === 'draft' ? 'degraded' : 'closed';
  const publicApplyPath = `/apply/${job.slug}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/dashboard/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Job Postings
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-slate-900">{job.title}</h2>
            <StatusBadge status={statusTone} label={job.status} />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700">
              <Users className="h-3.5 w-3.5" />
              {applications.length} Applications
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/dashboard/evaluations?jobId=${job._id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Rankings &amp; Shortlist
          </Link>
          <Link
            to={`/dashboard/jobs/${job._id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-4 w-4" />
            Edit
          </Link>
          {job.status !== 'published' && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Publish Job
            </button>
          )}
          {job.status !== 'closed' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              Close Job
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Metadata & Public Application Link */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Public Application Link
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <code className="truncate rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800">
              {publicApplyPath}
            </code>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                title="Copy full application URL"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
              <Link
                to={publicApplyPath}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                title="Open public application page"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Experience Requirement
          </p>
          <p className="mt-2 text-sm font-bold text-slate-900 capitalize">
            {job.experienceRequirement?.minYears}
            {job.experienceRequirement?.maxYears ? `–${job.experienceRequirement.maxYears}` : '+'}{' '}
            years · {job.experienceRequirement?.level}
          </p>
          {job.experienceRequirement?.summary && (
            <p className="mt-1 text-xs text-slate-500">{job.experienceRequirement.summary}</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Application Window
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-indigo-600" />
            Opens: {new Date(job.openingDate).toLocaleString()}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-indigo-600" />
            Closes: {new Date(job.closingDate).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Applicants for this Job */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Applicants ({applications.length})
          </h3>
          <Link
            to="/dashboard/candidates"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            View All Candidates
          </Link>
        </div>

        {applications.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No candidate applications received for this role yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Candidate</th>
                  <th className="py-2.5 px-4">Submitted</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Evaluation</th>
                  <th className="py-2.5 pl-4 text-right">Resume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr key={app._id}>
                    <td className="py-3 pr-4">
                      <Link
                        to={`/dashboard/candidates/${app._id}`}
                        className="font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {app.candidateDetails?.fullName}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {app.candidateDetails?.email} · {app.candidateDetails?.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {new Date(app.submittedAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status="ok" label={app.applicationStatus} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status="degraded" label={app.evaluationStatus} />
                    </td>
                    <td className="py-3 pl-4 text-right">
                      <button
                        type="button"
                        disabled={downloadingId === app._id}
                        onClick={() => handleDownloadResume(app)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <FileText className="h-3.5 w-3.5 text-indigo-600" />
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Description */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">Job Description</h3>
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
          {job.description}
        </p>
      </div>

      {/* Skill Weights & Preferred Skills */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">
            Required Skills &amp; Weights (100%)
          </h3>
          <div className="mt-4 space-y-3">
            {job.skillWeights?.map((item) => (
              <div key={item.skill}>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>{item.skill}</span>
                  <span>{item.weight}%</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600"
                    style={{ width: `${item.weight}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">Preferred Skills</h3>
          {job.preferredSkills?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {job.preferredSkills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700"
                >
                  {skill}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-400">No preferred skills specified.</p>
          )}

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-400">
            <p>Created: {new Date(job.createdAt).toLocaleString()}</p>
            <p className="mt-1">Last updated: {new Date(job.updatedAt).toLocaleString()}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
