import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Loader2,
  Play,
  Scale,
  Users,
  XCircle,
} from 'lucide-react';
import { getJobs } from '../services/jobService';
import {
  confirmJobShortlist,
  evaluateAllJobApplications,
  exportJobExcelReport,
  getJobEvaluationsRanking,
  previewJobShortlist,
} from '../services/applicationService';
import StatusBadge from '../components/StatusBadge';

const evalStatusTone = (status) => {
  if (status === 'completed') return 'ok';
  if (status === 'failed') return 'failed';
  return 'degraded';
};

export default function EvaluationsDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState(() => searchParams.get('jobId') || '');

  const [jobEvalData, setJobEvalData] = useState(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingRanking, setLoadingRanking] = useState(false);
  const [evaluatingAll, setEvaluatingAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Shortlisting & Tie Resolution State
  const [shortlistCount, setShortlistCount] = useState('5');
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [selectedTiedIds, setSelectedTiedIds] = useState([]);
  const [shortlistNotes, setShortlistNotes] = useState('');
  const [hrConfirmedCheck, setHrConfirmedCheck] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let active = true;
    const loadJobs = async () => {
      try {
        const list = await getJobs();
        if (!active) return;
        setJobs(list);
        if (!selectedJobId && list.length > 0) {
          setSelectedJobId(list[0]._id);
        }
      } catch (err) {
        if (active) setError(err.message || 'Failed to load job postings.');
      } finally {
        if (active) setLoadingJobs(false);
      }
    };
    loadJobs();
    return () => {
      active = false;
    };
  }, [selectedJobId]);

  const loadJobEvaluations = useCallback(async (jobId) => {
    if (!jobId) return;
    setLoadingRanking(true);
    setError('');
    try {
      const data = await getJobEvaluationsRanking(jobId);
      setJobEvalData(data);
    } catch (err) {
      setError(err.message || 'Failed to load evaluation rankings.');
    } finally {
      setLoadingRanking(false);
    }
  }, []);

  useEffect(() => {
    if (selectedJobId) {
      setPreview(null);
      setSelectedTiedIds([]);
      setHrConfirmedCheck(false);
      loadJobEvaluations(selectedJobId);
    }
  }, [selectedJobId, loadJobEvaluations]);

  const handleJobChange = (newId) => {
    setSelectedJobId(newId);
    setSearchParams(newId ? { jobId: newId } : {});
  };

  const handleExportExcel = async () => {
    if (!selectedJobId) return;
    setExporting(true);
    setError('');
    try {
      const slug = jobEvalData?.job?.slug || selectedJobId;
      await exportJobExcelReport(selectedJobId, slug);
    } catch (err) {
      setError(err.message || 'Unable to export Excel report.');
    } finally {
      setExporting(false);
    }
  };

  const handleEvaluateAll = async () => {
    if (!selectedJobId) return;
    setEvaluatingAll(true);
    setError('');
    setNotice('');
    try {
      const batch = await evaluateAllJobApplications(selectedJobId);
      setNotice(
        `Batch evaluation finished: ${batch.completedCount} completed, ${batch.manualReviewCount} manual review, ${batch.failedCount} failed.`
      );
      await loadJobEvaluations(selectedJobId);
    } catch (err) {
      setError(err.message || 'Batch evaluation failed.');
    } finally {
      setEvaluatingAll(false);
    }
  };

  const handlePreviewShortlist = async (e) => {
    e.preventDefault();
    if (!selectedJobId) return;
    setPreviewing(true);
    setError('');
    setNotice('');
    setSelectedTiedIds([]);
    setHrConfirmedCheck(false);

    try {
      const data = await previewJobShortlist(selectedJobId, Number(shortlistCount));
      setPreview(data);
    } catch (err) {
      setError(err.message || 'Unable to generate shortlist preview.');
    } finally {
      setPreviewing(false);
    }
  };

  const toggleTiedCandidate = (appId) => {
    if (!preview) return;
    setSelectedTiedIds((prev) => {
      if (prev.includes(appId)) {
        return prev.filter((id) => id !== appId);
      }
      if (prev.length >= preview.remainingSlotsForTie) {
        return prev;
      }
      return [...prev, appId];
    });
  };

  const handleConfirmShortlist = async () => {
    if (!preview || !selectedJobId) return;
    setError('');
    setNotice('');

    if (!hrConfirmedCheck) {
      setError('Please check the HR confirmation box before finalizing the shortlist.');
      return;
    }

    const definiteIds = preview.definiteSelected.map((c) => c.applicationId);
    const finalIds = preview.hasTieAtCutoff
      ? [...definiteIds, ...selectedTiedIds]
      : preview.proposedSelected.map((c) => c.applicationId);

    if (finalIds.length === 0) {
      setError('No candidates selected for shortlisting.');
      return;
    }

    if (preview.hasTieAtCutoff && selectedTiedIds.length === 0) {
      setError(
        `Please select up to ${preview.remainingSlotsForTie} candidate(s) from the tied group.`
      );
      return;
    }

    setConfirming(true);
    try {
      const res = await confirmJobShortlist(selectedJobId, {
        shortlistCount: preview.requestedCount,
        selectedApplicationIds: finalIds,
        confirm: true,
        notes: shortlistNotes,
      });
      setNotice(
        `Shortlist confirmed (${res.shortlistedCount} candidate(s) shortlisted). Other candidates were NOT automatically rejected.`
      );
      setPreview(null);
      setSelectedTiedIds([]);
      setHrConfirmedCheck(false);
      await loadJobEvaluations(selectedJobId);
    } catch (err) {
      setError(err.message || 'Unable to confirm shortlist.');
    } finally {
      setConfirming(false);
    }
  };

  const summary = jobEvalData?.summary || {
    totalApplications: 0,
    evaluatedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    manualReviewCount: 0,
  };

  const summaryCards = [
    { label: 'Total Applications', value: summary.totalApplications, icon: Users, tone: 'text-indigo-600 bg-indigo-50' },
    { label: 'Evaluated', value: summary.evaluatedCount, icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Pending', value: summary.pendingCount, icon: Clock, tone: 'text-amber-600 bg-amber-50' },
    { label: 'Manual Review', value: summary.manualReviewCount, icon: AlertTriangle, tone: 'text-orange-600 bg-orange-50' },
    { label: 'Failed', value: summary.failedCount, icon: XCircle, tone: 'text-rose-600 bg-rose-50' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Job Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            AI Evaluations, Ranking &amp; Shortlisting
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Inspect LangGraph scores, resolve cutoff ties side by side, and confirm shortlists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedJobId}
            onChange={(e) => handleJobChange(e.target.value)}
            disabled={loadingJobs || jobs.length === 0}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {jobs.length === 0 ? (
              <option value="">No jobs available</option>
            ) : (
              jobs.map((job) => (
                <option key={job._id} value={job._id}>
                  {job.title} ({job.applicationCount ?? 0} apps)
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={!selectedJobId || exporting}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 text-emerald-600" />
            )}
            {exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}
          </button>

          <button
            type="button"
            disabled={!selectedJobId || evaluatingAll}
            onClick={handleEvaluateAll}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {evaluatingAll ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {evaluatingAll ? 'Evaluating...' : 'Evaluate All Applicants'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* 5 Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {loadingRanking ? '—' : card.value}
              </p>
            </div>
          );
        })}
      </div>

      {loadingRanking ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
          Loading evaluation rankings...
        </div>
      ) : (
        <>
          {/* Shortlist Builder */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Award className="h-4 w-4 text-indigo-600" />
                  Shortlist Builder
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Enter how many candidates to shortlist. Cutoff ties require explicit HR decision.
                </p>
              </div>

              <form onSubmit={handlePreviewShortlist} className="flex items-center gap-2.5">
                <input
                  type="number"
                  min="1"
                  max="500"
                  required
                  value={shortlistCount}
                  onChange={(e) => setShortlistCount(e.target.value)}
                  className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!selectedJobId || previewing}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {previewing ? 'Calculating...' : 'Preview Shortlist'}
                </button>
              </form>
            </div>

            {jobEvalData?.shortlist && !preview && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800">
                <strong>Confirmed Shortlist Saved:</strong>{' '}
                {jobEvalData.shortlist.selectedApplicationIds?.length || 0} candidate(s) shortlisted
                on {new Date(jobEvalData.shortlist.confirmedAt).toLocaleString()}
                {jobEvalData.shortlist.notes ? ` · Notes: "${jobEvalData.shortlist.notes}"` : ''}
              </div>
            )}

            {/* Shortlist Preview & Tie Resolution */}
            {preview && (
              <div className="mt-6 space-y-5 border-t border-slate-100 pt-5">
                {preview.totalEvaluated === 0 ? (
                  <p className="text-sm text-slate-500">
                    No successfully evaluated candidates are available to shortlist yet.
                  </p>
                ) : (
                  <>
                    {/* Definite Top Candidates */}
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        {preview.hasTieAtCutoff
                          ? `Automatically Qualified Above Tie (${preview.definiteSelected.length})`
                          : `Proposed Top ${preview.proposedSelected.length} Candidate(s)`}
                      </h4>
                      {preview.definiteSelected.length === 0 ? (
                        <p className="mt-1 text-xs text-slate-500">
                          All qualifying slots are tied at score {preview.cutoffScore}.
                        </p>
                      ) : (
                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {preview.definiteSelected.map((cand) => (
                            <div
                              key={cand.applicationId}
                              className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <p className="font-semibold text-slate-900">
                                  #{cand.rank} · {cand.candidateName}
                                </p>
                                <p className="text-slate-500">{cand.applicationId}</p>
                              </div>
                              <span className="rounded-lg bg-white px-2 py-1 font-bold text-emerald-700">
                                {cand.overallScore}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Side-by-Side Cutoff Tie Resolution */}
                    {preview.hasTieAtCutoff && (
                      <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-amber-900">
                            <Scale className="h-5 w-5" />
                            <h4 className="text-sm font-bold">
                              Tie Detected at Cutoff Score ({preview.cutoffScore})
                            </h4>
                          </div>
                          <span className="rounded-full bg-amber-200/80 px-3 py-1 text-xs font-semibold text-amber-900">
                            Select {preview.remainingSlotsForTie} of {preview.tiedCandidates.length}{' '}
                            tied candidates ({selectedTiedIds.length} selected)
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-amber-800">
                          No automatic tie-breaker is applied. Compare skill evaluations and
                          resume evidence side by side below to make the final HR decision.
                        </p>

                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                          {preview.tiedCandidates.map((cand) => {
                            const isPicked = selectedTiedIds.includes(cand.applicationId);
                            return (
                              <div
                                key={cand.applicationId}
                                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition ${
                                  isPicked
                                    ? 'border-indigo-600 ring-2 ring-indigo-500/20'
                                    : 'border-slate-200'
                                }`}
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                                    <div>
                                      <p className="font-bold text-slate-900">
                                        {cand.candidateName}
                                      </p>
                                      <p className="text-xs text-slate-500">
                                        App ID: {cand.applicationId} · Score:{' '}
                                        <strong>{cand.overallScore}</strong>
                                      </p>
                                    </div>
                                    <Link
                                      to={`/dashboard/candidates/${cand.applicationId}`}
                                      className="text-xs font-semibold text-indigo-600 hover:underline"
                                    >
                                      Full Details
                                    </Link>
                                  </div>

                                  <div className="mt-3 space-y-2.5">
                                    {cand.skillEvaluation?.map((se) => (
                                      <div
                                        key={se.skill}
                                        className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs"
                                      >
                                        <div className="flex items-center justify-between">
                                          <span className="font-semibold text-slate-800">
                                            {se.skill}
                                          </span>
                                          <span className="font-semibold text-indigo-700">
                                            {se.status} ({se.score ?? 'review'})
                                          </span>
                                        </div>
                                        <p className="mt-1 italic text-slate-600">
                                          &ldquo;{se.evidence}&rdquo;
                                        </p>
                                        {se.source?.page && (
                                          <p className="mt-0.5 text-[11px] text-slate-400">
                                            Page {se.source.page} · {se.source.section}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => toggleTiedCandidate(cand.applicationId)}
                                  className={`mt-4 w-full rounded-xl px-4 py-2 text-xs font-semibold transition ${
                                    isPicked
                                      ? 'bg-indigo-600 text-white'
                                      : 'border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                                  }`}
                                >
                                  {isPicked ? 'Selected for Shortlist' : 'Select Tied Candidate'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Human Decision Confirmation */}
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <input
                        type="text"
                        value={shortlistNotes}
                        onChange={(e) => setShortlistNotes(e.target.value)}
                        placeholder="Optional HR decision notes (e.g. reason for tie selection)..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      />
                      <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hrConfirmedCheck}
                          onChange={(e) => setHrConfirmedCheck(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        I confirm this shortlist selection. Non-selected candidates will remain
                        unrejected.
                      </label>
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={handleConfirmShortlist}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {confirming ? 'Saving Shortlist...' : 'Confirm & Save Shortlist'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Ranked Evaluated Candidates Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Candidate Ranking ({jobEvalData?.rankedCandidates?.length || 0} Scored)
              </h3>
            </div>
            {!jobEvalData?.rankedCandidates?.length ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No candidates have completed automated scoring yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-5 py-3">Application ID</th>
                      <th className="px-5 py-3">Weighted Score</th>
                      <th className="px-5 py-3">Evaluation</th>
                      <th className="px-5 py-3">Decision</th>
                      <th className="px-5 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobEvalData.rankedCandidates.map((cand) => (
                      <tr key={cand.applicationId} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-bold text-indigo-700">#{cand.rank}</td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{cand.candidateName}</p>
                          <p className="text-xs text-slate-500">{cand.candidateEmail}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                            {cand.applicationId}
                          </code>
                        </td>
                        <td className="px-5 py-3.5 text-base font-bold text-slate-900">
                          {cand.overallScore}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge
                            status={evalStatusTone(cand.evaluationStatus)}
                            label={cand.evaluationStatus}
                          />
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge
                            status={cand.applicationStatus === 'shortlisted' ? 'ok' : 'degraded'}
                            label={cand.applicationStatus}
                          />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            to={`/dashboard/candidates/${cand.applicationId}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pending / Manual Review / Failed Candidates (Unranked, never assigned 0) */}
          {jobEvalData?.unrankedCandidates?.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-6 py-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Unranked Candidates ({jobEvalData.unrankedCandidates.length} — Pending / Manual
                  Review / Failed)
                </h3>
                <p className="text-xs text-slate-500">
                  Failed, pending, and manual-review evaluations are never assigned a score of 0.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Rank</th>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-5 py-3">Application ID</th>
                      <th className="px-5 py-3">Score</th>
                      <th className="px-5 py-3">Status &amp; Reason</th>
                      <th className="px-5 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobEvalData.unrankedCandidates.map((cand) => (
                      <tr key={cand.applicationId}>
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-400">Unranked</td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{cand.candidateName}</p>
                          <p className="text-xs text-slate-500">{cand.candidateEmail}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                            {cand.applicationId}
                          </code>
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-400">—</td>
                        <td className="px-5 py-3.5">
                          <StatusBadge
                            status={evalStatusTone(cand.evaluationStatus)}
                            label={cand.evaluationStatus}
                          />
                          {(cand.manualReviewReason || cand.error) && (
                            <p className="mt-1 max-w-md text-xs text-slate-500">
                              {cand.manualReviewReason || cand.error}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            to={`/dashboard/candidates/${cand.applicationId}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
