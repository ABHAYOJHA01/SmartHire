import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Server, Database, Cpu, Globe } from 'lucide-react';
import { fetchSystemHealth } from '../services/healthService';
import { API_BASE_URL } from '../services/apiClient';
import StatusBadge from './StatusBadge';

export default function SystemHealthPanel({ onStatusChange }) {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSystemHealth();
      setHealth(data);
      onStatusChange?.(data.status);
    } catch (err) {
      setHealth(null);
      setError(err.message || 'Backend unreachable');
      onStatusChange?.('unreachable');
    } finally {
      setLoading(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const dbStatus = health?.database?.status || (loading ? 'loading' : 'disconnected');
  const aiStatus = health?.aiService?.status || (loading ? 'loading' : 'unreachable');
  const backendStatus = health ? 'ok' : loading ? 'loading' : 'unreachable';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Live Service Connectivity
          </h3>
          <p className="mt-0.5 text-sm text-slate-500">
            End-to-end verification: React &rarr; Node.js ({API_BASE_URL}) &rarr; FastAPI &amp; MongoDB
          </p>
        </div>
        <button
          type="button"
          onClick={loadHealth}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Checking...' : 'Verify Connections'}
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <strong>Backend connection error:</strong> {error}. Ensure the Node.js server is running at{' '}
          <code className="rounded bg-rose-100 px-1 py-0.5 text-xs">{API_BASE_URL}</code>.
        </div>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Globe className="h-4 w-4 text-indigo-600" />
              Frontend
            </span>
            <StatusBadge status="ok" label="active" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">React + Vite</p>
          <p className="mt-1 text-xs text-slate-500">Axios client connected</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Server className="h-4 w-4 text-indigo-600" />
              Node API
            </span>
            <StatusBadge status={backendStatus} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">Express.js Gateway</p>
          <p className="mt-1 text-xs text-slate-500">
            {health ? `Uptime: ${health.uptimeSeconds}s (${health.environment})` : 'GET /api/health'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Database className="h-4 w-4 text-indigo-600" />
              MongoDB
            </span>
            <StatusBadge status={dbStatus} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">Mongoose ODM</p>
          <p className="mt-1 text-xs text-slate-500">
            {health?.database?.name
              ? `Database: ${health.database.name}`
              : health?.database?.configured === false
                ? 'MONGODB_URI not configured'
                : 'Awaiting MongoDB connection'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Cpu className="h-4 w-4 text-indigo-600" />
              AI Engine
            </span>
            <StatusBadge status={aiStatus} />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">FastAPI + LangGraph</p>
          <p className="mt-1 text-xs text-slate-500">
            {health?.aiService?.reachable
              ? `Latency: ${health.aiService.latencyMs}ms · Python ${health.aiService.data?.runtime?.python || ''}`
              : health?.aiService?.error || 'GET /health'}
          </p>
        </div>
      </div>
    </div>
  );
}
