/**
 * Pure deterministic ranking and cutoff tie-detection utilities.
 * Never assigns 0 to failed/pending/manual_review evaluations.
 * Never invents arbitrary tie-breakers at selection cutoffs.
 */

export const isSuccessfullyEvaluated = (app) =>
  app?.evaluationStatus === 'completed' &&
  typeof app?.evaluationResult?.finalScore === 'number' &&
  Number.isFinite(app.evaluationResult.finalScore);

export const computeEvaluationSummaryCounts = (applications = []) => {
  const counts = {
    totalApplications: applications.length,
    evaluatedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    manualReviewCount: 0,
  };

  for (const app of applications) {
    const status = app.evaluationStatus || 'pending';
    if (status === 'completed') {
      counts.evaluatedCount += 1;
    } else if (status === 'failed') {
      counts.failedCount += 1;
    } else if (status === 'manual_review') {
      counts.manualReviewCount += 1;
    } else {
      // pending | queued | in_progress
      counts.pendingCount += 1;
    }
  }

  return counts;
};

export const rankJobApplications = (applications = []) => {
  const evaluated = applications.filter(isSuccessfullyEvaluated);
  const unranked = applications.filter((app) => !isSuccessfullyEvaluated(app));

  // Sort evaluated candidates strictly by finalScore descending (keep original order on ties)
  const sortedEvaluated = [...evaluated].sort(
    (a, b) => b.evaluationResult.finalScore - a.evaluationResult.finalScore
  );

  // Standard competition ranking (1, 1, 3...) so equal scores share identical rank
  let currentRank = 0;
  let lastScore = null;
  const rankedList = sortedEvaluated.map((app, index) => {
    const score = app.evaluationResult.finalScore;
    if (lastScore === null || score !== lastScore) {
      currentRank = index + 1;
      lastScore = score;
    }
    return {
      applicationId: app._id.toString(),
      candidateId: app.candidateId?.toString?.() || String(app.candidateId),
      candidateName: app.candidateDetails?.fullName || 'Unknown Candidate',
      candidateEmail: app.candidateDetails?.email || '',
      candidatePhone: app.candidateDetails?.phone || '',
      overallScore: score,
      rank: currentRank,
      evaluationStatus: app.evaluationStatus,
      applicationStatus: app.applicationStatus,
      submittedAt: app.submittedAt,
      skillEvaluation: app.evaluationResult?.skillEvaluation || [],
      extractedProfile: app.extractedProfile || {},
      hrDecision: app.hrDecision || null,
    };
  });

  const unrankedList = unranked.map((app) => ({
    applicationId: app._id.toString(),
    candidateId: app.candidateId?.toString?.() || String(app.candidateId),
    candidateName: app.candidateDetails?.fullName || 'Unknown Candidate',
    candidateEmail: app.candidateDetails?.email || '',
    candidatePhone: app.candidateDetails?.phone || '',
    // Never assign 0 to failed, pending, or manual_review evaluations
    overallScore: null,
    rank: null,
    evaluationStatus: app.evaluationStatus || 'pending',
    applicationStatus: app.applicationStatus,
    manualReviewReason: app.evaluationResult?.manualReviewReason || null,
    error: app.evaluationResult?.error || app.processingError || null,
    submittedAt: app.submittedAt,
    hrDecision: app.hrDecision || null,
  }));

  return { rankedList, unrankedList };
};

export const computeShortlistProposal = (rankedList = [], requestedCount) => {
  const k = Math.floor(Number(requestedCount));
  if (!Number.isFinite(k) || k < 1) {
    throw new Error('shortlistCount must be a positive integer >= 1.');
  }

  if (rankedList.length === 0) {
    return {
      requestedCount: k,
      totalEvaluated: 0,
      hasTieAtCutoff: false,
      cutoffScore: null,
      remainingSlotsForTie: 0,
      definiteSelected: [],
      tiedCandidates: [],
      proposedSelected: [],
    };
  }

  if (rankedList.length <= k) {
    return {
      requestedCount: k,
      totalEvaluated: rankedList.length,
      hasTieAtCutoff: false,
      cutoffScore: rankedList[rankedList.length - 1].overallScore,
      remainingSlotsForTie: 0,
      definiteSelected: rankedList,
      tiedCandidates: [],
      proposedSelected: rankedList,
    };
  }

  const cutoffScore = rankedList[k - 1].overallScore;
  const nextScore = rankedList[k].overallScore;

  if (nextScore !== cutoffScore) {
    const selected = rankedList.slice(0, k);
    return {
      requestedCount: k,
      totalEvaluated: rankedList.length,
      hasTieAtCutoff: false,
      cutoffScore,
      remainingSlotsForTie: 0,
      definiteSelected: selected,
      tiedCandidates: [],
      proposedSelected: selected,
    };
  }

  // Tie detected at the cutoff boundary: do NOT invent arbitrary tie-breakers
  const definiteSelected = rankedList.filter((item) => item.overallScore > cutoffScore);
  const tiedCandidates = rankedList.filter((item) => item.overallScore === cutoffScore);
  const remainingSlotsForTie = k - definiteSelected.length;

  return {
    requestedCount: k,
    totalEvaluated: rankedList.length,
    hasTieAtCutoff: true,
    cutoffScore,
    remainingSlotsForTie,
    definiteSelected,
    tiedCandidates,
    proposedSelected: definiteSelected,
  };
};
