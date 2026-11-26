import apiClient from './apiClient';

export const fetchSystemHealth = async () => {
  const { data } = await apiClient.get('/api/health');
  return data;
};

export const verifyAiConnection = async () => {
  const { data } = await apiClient.get('/api/health/ai');
  return data;
};
