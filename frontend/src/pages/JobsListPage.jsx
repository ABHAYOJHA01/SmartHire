import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Calendar,
  Eye,
  Pencil,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Loader2,
  Copy,
  Check,
  Users,
} from 'lucide-react';
import { closeJob, getJobs, publishJob } from '../services/jobService';
import StatusBadge from '../components/StatusBadge';

const statusBadgeStyle = (status) => {
  if (status === 'published') return 'ok';
  if (status === 'draft') return 'degraded';
  return 'closed';
};

export default function JobsListPage() {
  const [jobs, setJobs] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const handleCopyApplyLink = (job) => {
    const url = `${window.location.origin}/apply/${job.slug}`;
    navigator.clipboard?.writeText(url);
    setCopiedId(job._id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const data = await getJobs(params);
      setJobs(data);
    } catch (err) {
      setError(err.message || 'Failed to load job postings.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handlePublish = async (id) => {
    setBusyId(id);
    setError('');
    try {
      const updated = await publishJob(id);
      setJobs((prev) => prev.map((j) => (j._id === id ? updated : j)));
    } catch (err) {
      setError(err.message || 'Failed to publish job.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = async (id) => {
    setBusyId(id);
    setError('');
    try {
      const updated = await closeJob(id);
      setJobs((prev) => prev.map((j) => (j._id === id ? updated : j)));
    } catch (err) {
      setError(err.message || 'Failed to close job.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Job Postings</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Create, publish, update, and manage weighted job requisitions.
          </p>
        </div>
        <Link
          to="/dashboard/jobs/new"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Create Job
        </Link>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'published', 'draft', 'closed'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === tab
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, skill, slug..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          Loading job postings...
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Briefcase className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold text-slate-900">No job postings found</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Create your first job requisition with skill weights totaling 100% to start building your hiring pipeline.
          </p>
          <Link
            to="/dashboard/jobs/new"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Your First Job
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {jobs.map((job) => (
            <div
              key={job._id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to={`/dashboard/jobs/${job._id}`}
                      className="text-lg font-bold text-slate-900 hover:text-indigo-600"
                    >
                      {job.title}
                    </Link>
                    <StatusBadge status={statusBadgeStyle(job.status)} label={job.status} />
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      <Users className="h-3 w-3 text-indigo-600" />
                      {job.applicationCount ?? 0} Applicants
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Link: <code className="rounded bg-slate-100 px-1.5 py-0.5">/apply/{job.slug}</code> ·{' '}
                    Experience: {job.experienceRequirement?.minYears}+ yrs (
                    {job.experienceRequirement?.level})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyApplyLink(job)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === job._id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied Link
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                  <Link
                    to={`/dashboard/jobs/${job._id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Details
                  </Link>
                  <Link
                    to={`/dashboard/jobs/${job._id}/edit`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Link>
                  {job.status !== 'published' && (
                    <button
                      type="button"
                      disabled={busyId === job._id}
                      onClick={() => handlePublish(job._id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Publish
                    </button>
                  )}
                  {job.status !== 'closed' && (
                    <button
                      type="button"
                      disabled={busyId === job._id}
                      onClick={() => handleClose(job._id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Close
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {job.skillWeights?.map((sw) => (
                  <span
                    key={sw.skill}
                    className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-700"
                  >
                    {sw.skill}: <strong>{sw.weight}%</strong>
                  </span>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Opens: {new Date(job.openingDate).toLocaleString()}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Closes: {new Date(job.closingDate).toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
