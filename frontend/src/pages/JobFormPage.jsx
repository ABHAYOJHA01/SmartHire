import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Save } from 'lucide-react';
import SkillWeightsEditor from '../components/SkillWeightsEditor';
import { createJob, getJobById, updateJob } from '../services/jobService';

const toLocalDatetimeInput = (isoString) => {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
};

const defaultSkillWeights = [
  { skill: 'React', weight: 25 },
  { skill: 'Node.js', weight: 25 },
  { skill: 'MongoDB', weight: 20 },
  { skill: 'REST APIs', weight: 20 },
  { skill: 'Docker', weight: 10 },
];

export default function JobFormPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(isEditing);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [minYears, setMinYears] = useState('2');
  const [maxYears, setMaxYears] = useState('5');
  const [level, setLevel] = useState('mid');
  const [expSummary, setExpSummary] = useState('');
  const [skillWeights, setSkillWeights] = useState(defaultSkillWeights);
  const [preferredSkillsText, setPreferredSkillsText] = useState('TypeScript, AWS');
  const [openingDate, setOpeningDate] = useState(() =>
    toLocalDatetimeInput(new Date().toISOString())
  );
  const [closingDate, setClosingDate] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString())
  );
  const [slug, setSlug] = useState('');
  const [status, setStatus] = useState('draft');

  useEffect(() => {
    if (!isEditing) return;
    let active = true;
    const load = async () => {
      try {
        const job = await getJobById(id);
        if (!active) return;
        setTitle(job.title || '');
        setDescription(job.description || '');
        setMinYears(String(job.experienceRequirement?.minYears ?? 0));
        setMaxYears(
          job.experienceRequirement?.maxYears !== null &&
            job.experienceRequirement?.maxYears !== undefined
            ? String(job.experienceRequirement.maxYears)
            : ''
        );
        setLevel(job.experienceRequirement?.level || 'mid');
        setExpSummary(job.experienceRequirement?.summary || '');
        setSkillWeights(
          job.skillWeights?.length ? job.skillWeights : [{ skill: '', weight: 100 }]
        );
        setPreferredSkillsText((job.preferredSkills || []).join(', '));
        setOpeningDate(toLocalDatetimeInput(job.openingDate));
        setClosingDate(toLocalDatetimeInput(job.closingDate));
        setSlug(job.slug || '');
        setStatus(job.status || 'draft');
      } catch (err) {
        if (active) setError(err.message || 'Failed to load job.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [id, isEditing]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanedWeights = skillWeights
      .map((item) => ({ skill: item.skill.trim(), weight: Number(item.weight) }))
      .filter((item) => item.skill);

    const total = cleanedWeights.reduce((sum, item) => sum + item.weight, 0);
    if (cleanedWeights.length === 0) {
      setError('Please add at least one required skill and weight.');
      return;
    }
    if (Math.abs(total - 100) > 1e-6) {
      setError(`Skill weights must total 100% (currently ${total}%).`);
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      experienceRequirement: {
        minYears: Number(minYears),
        maxYears: maxYears === '' ? null : Number(maxYears),
        level,
        summary: expSummary.trim(),
      },
      requiredSkills: cleanedWeights.map((item) => item.skill),
      preferredSkills: preferredSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      skillWeights: cleanedWeights,
      openingDate: new Date(openingDate).toISOString(),
      closingDate: new Date(closingDate).toISOString(),
      status,
      ...(slug.trim() ? { slug: slug.trim() } : {}),
    };

    setSubmitting(true);
    try {
      const saved = isEditing ? await updateJob(id, payload) : await createJob(payload);
      navigate(`/dashboard/jobs/${saved._id}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Failed to save job.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Loading job details...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to="/dashboard/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Job Postings
          </Link>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            {isEditing ? 'Edit Job Posting' : 'Create New Job Posting'}
          </h2>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Job Title</label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Senior Full-Stack Engineer"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">Job Description</label>
            <textarea
              required
              minLength={20}
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe responsibilities, technical architecture, and role expectations..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Min Experience (Years)
            </label>
            <input
              type="number"
              min="0"
              max="60"
              required
              value={minYears}
              onChange={(e) => setMinYears(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Max Experience (Years, optional)
            </label>
            <input
              type="number"
              min="0"
              max="60"
              value={maxYears}
              onChange={(e) => setMaxYears(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Seniority Level</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="entry">Entry</option>
              <option value="mid">Mid-Level</option>
              <option value="senior">Senior</option>
              <option value="lead">Lead</option>
              <option value="executive">Executive</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Experience Summary <span className="text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              value={expSummary}
              onChange={(e) => setExpSummary(e.target.value)}
              placeholder="e.g. 2-5 years in production Node/React"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Skill Weights Editor */}
        <SkillWeightsEditor items={skillWeights} onChange={setSkillWeights} />

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700">
              Preferred Skills <span className="text-slate-400">(comma-separated)</span>
            </label>
            <input
              type="text"
              value={preferredSkillsText}
              onChange={(e) => setPreferredSkillsText(e.target.value)}
              placeholder="TypeScript, GraphQL, Kubernetes"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Opening Date &amp; Time
            </label>
            <input
              type="datetime-local"
              required
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Closing Date &amp; Time
            </label>
            <input
              type="datetime-local"
              required
              value={closingDate}
              onChange={(e) => setClosingDate(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Application Slug <span className="text-slate-400">(auto-generated if blank)</span>
            </label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="senior-fullstack-engineer"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Job Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              {isEditing && <option value="closed">Closed</option>}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
          <Link
            to="/dashboard/jobs"
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {submitting ? 'Saving...' : isEditing ? 'Update Job' : 'Save Job'}
          </button>
        </div>
      </form>
    </div>
  );
}
