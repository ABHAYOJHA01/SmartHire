import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler.js';

const EXPERIENCE_LEVELS = ['entry', 'mid', 'senior', 'lead', 'executive'];
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const normalizeSkillList = (skills) => {
  if (!Array.isArray(skills)) return [];
  const seen = new Set();
  const normalized = [];

  for (const item of skills) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  return normalized;
};

export const normalizeAndValidateSkillWeights = (requiredSkillsInput, skillWeightsInput) => {
  const requiredSkills = normalizeSkillList(requiredSkillsInput);
  if (requiredSkills.length === 0) {
    throw new AppError('At least one required skill is required.', 400, 'VALIDATION_ERROR');
  }

  let rawEntries = [];
  if (Array.isArray(skillWeightsInput)) {
    rawEntries = skillWeightsInput.map((entry) => ({
      skill: typeof entry?.skill === 'string' ? entry.skill.trim() : '',
      weight: Number(entry?.weight),
    }));
  } else if (skillWeightsInput && typeof skillWeightsInput === 'object') {
    rawEntries = Object.entries(skillWeightsInput).map(([skill, weight]) => ({
      skill: skill.trim(),
      weight: Number(weight),
    }));
  } else {
    throw new AppError(
      'skillWeights must be provided as an array of { skill, weight } or a skill-to-weight object.',
      400,
      'VALIDATION_ERROR'
    );
  }

  if (rawEntries.length === 0) {
    throw new AppError('Skill weights are required.', 400, 'VALIDATION_ERROR');
  }

  const requiredMap = new Map(requiredSkills.map((s) => [s.toLowerCase(), s]));
  const weightMap = new Map();

  for (const entry of rawEntries) {
    if (!entry.skill) {
      throw new AppError('Each skill weight entry must include a skill name.', 400, 'VALIDATION_ERROR');
    }

    const key = entry.skill.toLowerCase();
    if (!requiredMap.has(key)) {
      throw new AppError(
        `Skill weight provided for "${entry.skill}", which is not listed in requiredSkills.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    if (weightMap.has(key)) {
      throw new AppError(`Duplicate weight entry for skill "${entry.skill}".`, 400, 'VALIDATION_ERROR');
    }

    if (!Number.isFinite(entry.weight) || entry.weight <= 0 || entry.weight > 100) {
      throw new AppError(
        `Weight for "${entry.skill}" must be a positive number between 1 and 100.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    weightMap.set(key, {
      skill: requiredMap.get(key),
      weight: Number(entry.weight),
    });
  }

  for (const [key, originalSkill] of requiredMap.entries()) {
    if (!weightMap.has(key)) {
      throw new AppError(
        `Missing skill weight for required skill "${originalSkill}".`,
        400,
        'VALIDATION_ERROR'
      );
    }
  }

  const normalizedWeights = Array.from(weightMap.values());
  const totalWeight = normalizedWeights.reduce((sum, item) => sum + item.weight, 0);

  if (Math.abs(totalWeight - 100) > 1e-6) {
    throw new AppError(
      `Total skill weights must equal 100 (currently ${Number(totalWeight.toFixed(2))}).`,
      400,
      'INVALID_SKILL_WEIGHTS',
      { totalWeight }
    );
  }

  return {
    requiredSkills,
    skillWeights: normalizedWeights,
  };
};

export const validateExperienceRequirement = (expInput) => {
  if (!expInput || typeof expInput !== 'object') {
    throw new AppError('experienceRequirement is required.', 400, 'VALIDATION_ERROR');
  }

  const minYears = Number(expInput.minYears);
  if (!Number.isFinite(minYears) || minYears < 0 || minYears > 60) {
    throw new AppError(
      'experienceRequirement.minYears must be a number between 0 and 60.',
      400,
      'VALIDATION_ERROR'
    );
  }

  let maxYears = null;
  if (expInput.maxYears !== undefined && expInput.maxYears !== null && expInput.maxYears !== '') {
    maxYears = Number(expInput.maxYears);
    if (!Number.isFinite(maxYears) || maxYears < minYears || maxYears > 60) {
      throw new AppError(
        'experienceRequirement.maxYears must be greater than or equal to minYears (max 60).',
        400,
        'VALIDATION_ERROR'
      );
    }
  }

  const level = typeof expInput.level === 'string' ? expInput.level.trim().toLowerCase() : 'mid';
  if (!EXPERIENCE_LEVELS.includes(level)) {
    throw new AppError(
      `experienceRequirement.level must be one of: ${EXPERIENCE_LEVELS.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }

  const summary =
    typeof expInput.summary === 'string' ? expInput.summary.trim().slice(0, 200) : '';

  return { minYears, maxYears, level, summary };
};

export const validateJobDates = (openingInput, closingInput) => {
  const openingDate = new Date(openingInput);
  const closingDate = new Date(closingInput);

  if (Number.isNaN(openingDate.getTime())) {
    throw new AppError('A valid openingDate is required.', 400, 'VALIDATION_ERROR');
  }
  if (Number.isNaN(closingDate.getTime())) {
    throw new AppError('A valid closingDate is required.', 400, 'VALIDATION_ERROR');
  }
  if (closingDate <= openingDate) {
    throw new AppError('closingDate must be strictly after openingDate.', 400, 'VALIDATION_ERROR');
  }

  return { openingDate, closingDate };
};

export const generateJobSlug = (title, customSlug) => {
  if (typeof customSlug === 'string' && customSlug.trim()) {
    const cleaned = customSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleaned || !SLUG_REGEX.test(cleaned)) {
      throw new AppError(
        'Application slug must contain only lowercase letters, numbers, and hyphens.',
        400,
        'VALIDATION_ERROR'
      );
    }
    return cleaned;
  }

  const base = (title || 'job')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'job';

  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
};
