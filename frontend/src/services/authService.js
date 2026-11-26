import apiClient from './apiClient';

export const registerHr = async (payload) => {
  const { data } = await apiClient.post('/api/auth/register', payload);
  return data.data;
};

export const loginHr = async (payload) => {
  const { data } = await apiClient.post('/api/auth/login', payload);
  return data.data;
};

export const logoutHr = async () => {
  const { data } = await apiClient.post('/api/auth/logout');
  return data;
};

export const getCurrentHr = async () => {
  const { data } = await apiClient.get('/api/auth/me');
  return data.data.user;
};
