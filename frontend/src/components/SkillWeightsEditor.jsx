import { useState } from 'react';
import { Plus, Trash2, Scale, CheckCircle2, AlertCircle } from 'lucide-react';

export default function SkillWeightsEditor({ items, onChange }) {
  const [newSkill, setNewSkill] = useState('');
  const [newWeight, setNewWeight] = useState('20');

  const totalWeight = items.reduce((sum, item) => sum + (Number(item.weight) || 0), 0);
  const isBalanced = Math.abs(totalWeight - 100) < 1e-6 && items.length > 0;

  const handleAddSkill = () => {
    const trimmed = newSkill.trim();
    if (!trimmed) return;
    if (items.some((item) => item.skill.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }

    const parsedWeight = Math.max(1, Math.min(100, Number(newWeight) || 10));
    onChange([...items, { skill: trimmed, weight: parsedWeight }]);
    setNewSkill('');
    setNewWeight('');
  };

  const handleWeightChange = (index, value) => {
    const next = items.map((item, i) =>
      i === index ? { ...item, weight: value === '' ? '' : Number(value) } : item
    );
    onChange(next);
  };

  const handleSkillNameChange = (index, value) => {
    const next = items.map((item, i) => (i === index ? { ...item, skill: value } : item));
    onChange(next);
  };

  const handleRemove = (index) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const handleAutoBalance = () => {
    if (items.length === 0) return;
    const base = Math.floor(100 / items.length);
    let remainder = 100 - base * items.length;
    const balanced = items.map((item) => {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      return { ...item, weight: base + extra };
    });
    onChange(balanced);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Required Skills &amp; Evaluation Weights
          </h3>
          <p className="text-xs text-slate-500">
            Assign importance percentages to each required skill. Total must equal 100%.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAutoBalance}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <Scale className="h-3.5 w-3.5" />
            Auto-Balance 100%
          </button>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              isBalanced
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            {isBalanced ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5" />
            )}
            Total: {Number(totalWeight.toFixed(2))} / 100%
          </span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full transition-all duration-200 ${
            isBalanced
              ? 'bg-emerald-500'
              : totalWeight > 100
                ? 'bg-rose-500'
                : 'bg-indigo-600'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, totalWeight))}%` }}
        />
      </div>

      {/* Skill list */}
      <div className="mt-4 space-y-2.5">
        {items.map((item, idx) => (
          <div
            key={`${idx}-${item.skill}`}
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5"
          >
            <input
              type="text"
              value={item.skill}
              onChange={(e) => handleSkillNameChange(idx, e.target.value)}
              placeholder="Skill name (e.g. React)"
              className="min-w-[160px] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={item.weight}
                onChange={(e) => handleWeightChange(idx, e.target.value)}
                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-right text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <span className="text-xs font-medium text-slate-500">%</span>
            </div>
            <button
              type="button"
              onClick={() => handleRemove(idx)}
              aria-label={`Remove ${item.skill}`}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Add new skill row */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <input
          type="text"
          value={newSkill}
          onChange={(e) => setNewSkill(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddSkill();
            }
          }}
          placeholder="Add required skill (e.g. Docker)"
          className="min-w-[180px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />
        <input
          type="number"
          min="1"
          max="100"
          value={newWeight}
          onChange={(e) => setNewWeight(e.target.value)}
          placeholder="Weight"
          className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAddSkill}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Add Skill
        </button>
      </div>
    </div>
  );
}
