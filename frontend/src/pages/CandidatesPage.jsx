import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, Loader2, Search, Users, FileText } from 'lucide-react';
import { downloadApplicationResume, getHrApplications } from '../services/applicationService';
import { getJobs } from '../services/jobService';
import StatusBadge from '../components/StatusBadge';

export default function CandidatesPage() {
  const [applications, setApplications] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [jobFilter, setJobFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  useEffect(() => {
    getJobs()
      .then(setJobs)
      .catch(() => {});
  }, []);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (jobFilter) params.jobId = jobFilter;
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const data = await getHrApplications(params);
      setApplications(data);
    } catch (err) {
      setError(err.message || 'Failed to load candidate applications.');
    } finally {
      setLoading(false);
    }
  }, [jobFilter, statusFilter, search]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const handleDownload = async (app) => {
    setDownloadingId(app._id);
    try {
      await downloadApplicationResume(app._id, app.resume?.originalName || 'resume.pdf');
    } catch (err) {
      setError(err.message || 'Unable to download resume.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Candidates &amp; Applications</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Review submitted applications, check status, and download candidate resumes.
        </p>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate name or email..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Job Postings</option>
          {jobs.map((job) => (
            <option key={job._id} value={job._id}>
              {job.title}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Application Statuses</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          Loading candidate applications...
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold text-slate-900">No applications yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Publish a job and share its public <code className="rounded bg-slate-100 px-1">/apply/:slug</code>{' '}
            link with candidates to begin receiving resumes.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Candidate</th>
                  <th className="px-5 py-3.5">Job Role</th>
                  <th className="px-5 py-3.5">Submitted</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">AI Evaluation</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => (
                  <tr key={app._id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <Link
                        to={`/dashboard/candidates/${app._id}`}
                        className="font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {app.candidateDetails?.fullName}
                      </Link>
                      <p className="text-xs text-slate-500">{app.candidateDetails?.email}</p>
                      <p className="text-xs text-slate-400">{app.candidateDetails?.phone}</p>
                    </td>
                    <td className="px-5 py-4">
                      {app.jobId ? (
                        <Link
                          to={`/dashboard/jobs/${app.jobId._id}`}
                          className="font-medium text-indigo-600 hover:text-indigo-700"
                        >
                          {app.jobId.title}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600">
                      {new Date(app.submittedAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge
                        status={app.applicationStatus === 'shortlisted' ? 'ok' : 'degraded'}
                        label={app.applicationStatus}
                      />
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          status={
                            app.evaluationStatus === 'completed'
                              ? 'ok'
                              : app.evaluationStatus === 'failed'
                                ? 'failed'
                                : 'degraded'
                          }
                          label={app.evaluationStatus}
                        />
                        {app.evaluationStatus === 'completed' &&
                          typeof app.evaluationResult?.finalScore === 'number' && (
                            <span className="text-xs font-bold text-slate-800">
                              {app.evaluationResult.finalScore}
                            </span>
                          )}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/dashboard/candidates/${app._id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </Link>
                        <button
                          type="button"
                          disabled={downloadingId === app._id}
                          onClick={() => handleDownload(app)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {downloadingId === app._id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <FileText className="h-3.5 w-3.5 text-indigo-600" />
                        Resume
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
