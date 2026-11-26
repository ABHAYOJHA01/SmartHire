import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
  FileCheck2,
  Plus,
  Users,
  XCircle,
} from 'lucide-react';
import SystemHealthPanel from '../components/SystemHealthPanel';
import { getJobs } from '../services/jobService';
import { getHrEvaluationSummary } from '../services/applicationService';
import { useAuth } from '../context/AuthContext';

export default function DashboardOverview() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [evalSummary, setEvalSummary] = useState({
    totalApplications: 0,
    evaluatedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    manualReviewCount: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [list, summary] = await Promise.all([
          getJobs(),
          getHrEvaluationSummary().catch(() => null),
        ]);
        if (active) {
          setJobs(list);
          if (summary) setEvalSummary(summary);
        }
      } catch {
        // Non-blocking on overview if DB is temporarily unavailable
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const publishedCount = jobs.filter((j) => j.status === 'published').length;

  const jobStats = [
    {
      label: 'Total HR Jobs',
      value: loading ? '—' : String(jobs.length),
      note: `${publishedCount} published`,
      icon: Briefcase,
    },
    {
      label: 'Total Applications',
      value: loading ? '—' : String(evalSummary.totalApplications),
      note: 'Across all job postings',
      icon: Users,
    },
    {
      label: 'Evaluated Candidates',
      value: loading ? '—' : String(evalSummary.evaluatedCount),
      note: 'Scored via LangGraph',
      icon: FileCheck2,
    },
  ];

  const evaluationBreakdown = [
    {
      label: 'Pending Evaluations',
      value: loading ? '—' : String(evalSummary.pendingCount),
      icon: Clock,
      tone: 'text-amber-600 bg-amber-50',
    },
    {
      label: 'Manual Review Required',
      value: loading ? '—' : String(evalSummary.manualReviewCount),
      icon: AlertTriangle,
      tone: 'text-orange-600 bg-orange-50',
    },
    {
      label: 'Failed Evaluations',
      value: loading ? '—' : String(evalSummary.failedCount),
      icon: XCircle,
      tone: 'text-rose-600 bg-rose-50',
    },
  ];

  const checklist = [
    { label: 'Phase 1–3: Foundation, HR Auth, Weighted Jobs & Application Portal', done: true },
    { label: 'Phase 4: PDF/DOCX Parsing, ChromaDB RAG & Structured Extraction', done: true },
    { label: 'Phase 5: 6-Node LangGraph Rubric Evaluation & Validation', done: true },
    { label: 'Phase 6: HR Evaluation Dashboard, Ranking, Tie Resolution & Shortlisting', done: true },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Welcome back, {user?.name || 'Recruiter'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Monitor applications, LangGraph evaluation statuses, and shortlisting progress.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/dashboard/evaluations"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Evaluations &amp; Shortlist
          </Link>
          <Link
            to="/dashboard/jobs/new"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Job
          </Link>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        {jobStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">{stat.label}</p>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{stat.value}</p>
              <p className="mt-1 text-xs text-slate-400">{stat.note}</p>
            </div>
          );
        })}
      </div>

      {/* Evaluation Queue & Review Breakdown */}
      <div className="grid gap-4 sm:grid-cols-3">
        {evaluationBreakdown.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to="/dashboard/evaluations"
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">{item.label}</p>
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold text-slate-900">{item.value}</p>
            </Link>
          );
        })}
      </div>

      {/* Live Service Health */}
      <SystemHealthPanel />

      {/* Platform Readiness */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          Platform Capabilities
        </h3>
        <ul className="mt-4 space-y-3">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-3 text-sm">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="text-slate-700">{item.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
