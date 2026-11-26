import apiClient from './apiClient';

export const getPublicJobBySlug = async (jobSlug) => {
  const { data } = await apiClient.get(`/api/jobs/public/${jobSlug}`);
  return data.data;
};

export const submitPublicApplication = async (jobSlug, formData) => {
  const { data } = await apiClient.post(`/api/applications/apply/${jobSlug}`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    timeout: 20000,
  });
  return data.data.application;
};

export const getHrApplications = async (params = {}) => {
  const { data } = await apiClient.get('/api/applications', { params });
  return data.data.applications;
};

export const getApplicationsByJob = async (jobId) => {
  const { data } = await apiClient.get(`/api/applications/job/${jobId}`);
  return data.data.applications;
};

export const getHrEvaluationSummary = async () => {
  const { data } = await apiClient.get('/api/applications/summary');
  return data.data.summary;
};

export const getJobEvaluationsRanking = async (jobId) => {
  const { data } = await apiClient.get(`/api/jobs/${jobId}/evaluations`);
  return data.data;
};

export const previewJobShortlist = async (jobId, shortlistCount) => {
  const { data } = await apiClient.post(`/api/jobs/${jobId}/shortlist/preview`, {
    shortlistCount: Number(shortlistCount),
  });
  return data.data;
};

export const confirmJobShortlist = async (jobId, payload) => {
  const { data } = await apiClient.post(`/api/jobs/${jobId}/shortlist/confirm`, payload);
  return data.data;
};

export const startCandidateEvaluation = async (applicationId) => {
  const { data } = await apiClient.post(`/api/applications/${applicationId}/evaluate`);
  return data.data;
};

export const getCandidateEvaluation = async (applicationId) => {
  const { data } = await apiClient.get(`/api/applications/${applicationId}/evaluation`);
  return data.data;
};

export const evaluateAllJobApplications = async (jobId) => {
  const { data } = await apiClient.post(`/api/jobs/${jobId}/evaluate-all`, {}, { timeout: 120000 });
  return data.data;
};

export const downloadApplicationResume = async (applicationId, filename = 'resume.pdf') => {
  const response = await apiClient.get(`/api/applications/${applicationId}/resume`, {
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(blobUrl);
};

export const exportJobExcelReport = async (jobId, slug = 'smarthire-job') => {
  const response = await apiClient.get(`/api/jobs/${jobId}/export/excel`, {
    responseType: 'blob',
    timeout: 30000,
  });
  const blobUrl = window.URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = `${slug}-evaluations-report.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(blobUrl);
};
