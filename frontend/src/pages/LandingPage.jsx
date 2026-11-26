import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Database,
  FileSearch,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import SystemHealthPanel from '../components/SystemHealthPanel';

const capabilities = [
  {
    icon: FileSearch,
    title: 'Structured Resume Parsing',
    description:
      'Extract skills, work history, education, and measurable impact into normalized candidate profiles.',
  },
  {
    icon: BrainCircuit,
    title: 'LangGraph Agent Workflows',
    description:
      'Multi-step stateful AI orchestration for deterministic scoring, gap analysis, and evidence tracing.',
  },
  {
    icon: ShieldCheck,
    title: 'Transparent Screening Rubrics',
    description:
      'Explainable candidate rankings anchored to job requirements instead of opaque black-box scores.',
  },
  {
    icon: Database,
    title: 'MongoDB Persistence',
    description:
      'Scalable document storage for job descriptions, candidate pipelines, and evaluation audit trails.',
  },
];

const architectureStack = [
  {
    layer: 'Presentation Layer',
    tech: 'React + Vite + Tailwind CSS',
    role: 'Responsive landing experience, HR dashboard shell, and Axios API integration.',
    host: 'Vercel',
  },
  {
    layer: 'API Gateway & Persistence',
    tech: 'Node.js + Express + Mongoose',
    role: 'REST APIs, CORS, centralized error handling, MongoDB connectivity, and AI service orchestration.',
    host: 'Render',
  },
  {
    layer: 'AI & Agent Engine',
    tech: 'Python FastAPI + LangGraph',
    role: 'Dedicated microservice for LLM workflows, resume intelligence, and structured candidate scoring.',
    host: 'Render',
  },
];

export default function LandingPage() {
  const [apiStatus, setApiStatus] = useState(null);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar apiStatus={apiStatus} />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(79,70,229,0.09),_transparent_50%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              Phase 1 Foundation — Multi-Service AI Architecture
            </div>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Hire Smarter with{' '}
              <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
                Explainable AI
              </span>
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-slate-600">
              SmartHire AI unifies a modern HR workspace, an Express &amp; MongoDB API
              backbone, and a dedicated FastAPI + LangGraph AI microservice to evaluate
              candidates with speed, transparency, and rigor.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                Open HR Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#live-status"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Verify Live Connectivity
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Built for Modern Talent Teams
          </h2>
          <p className="mt-2 text-slate-600">
            Modular services cleanly separated for independent scaling, testing, and cloud
            deployment.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {capabilities.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-200 hover:shadow-md"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture */}
      <section id="architecture" className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-600">
            <Layers className="h-4 w-4" />
            Service Topology
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Three-Tier Cloud-Ready Foundation
          </h2>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {architectureStack.map((tier) => (
              <div
                key={tier.layer}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                      {tier.layer}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {tier.host}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-slate-900">{tier.tech}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {tier.role}
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-2 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Phase 1 Ready
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live System Health */}
      <section id="live-status" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <SystemHealthPanel onStatusChange={setApiStatus} />
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>SmartHire AI — Phase 1 Project Foundation</p>
          <p>React · Node.js · FastAPI · LangGraph · MongoDB</p>
        </div>
      </footer>
    </div>
  );
}
