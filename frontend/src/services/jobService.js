import apiClient from './apiClient';

export const getJobs = async (params = {}) => {
  const { data } = await apiClient.get('/api/jobs', { params });
  return data.data.jobs;
};

export const getJobById = async (id) => {
  const { data } = await apiClient.get(`/api/jobs/${id}`);
  return data.data.job;
};

export const createJob = async (payload) => {
  const { data } = await apiClient.post('/api/jobs', payload);
  return data.data.job;
};

export const updateJob = async (id, payload) => {
  const { data } = await apiClient.put(`/api/jobs/${id}`, payload);
  return data.data.job;
};

export const publishJob = async (id) => {
  const { data } = await apiClient.patch(`/api/jobs/${id}/publish`);
  return data.data.job;
};

export const closeJob = async (id) => {
  const { data } = await apiClient.patch(`/api/jobs/${id}/close`);
  return data.data.job;
};
