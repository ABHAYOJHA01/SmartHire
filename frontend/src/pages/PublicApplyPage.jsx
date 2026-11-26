import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Lock,
  Sparkles,
  Upload,
} from 'lucide-react';
import { getPublicJobBySlug, submitPublicApplication } from '../services/applicationService';

const ALLOWED_EXTENSIONS = ['.pdf', '.docx'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

export default function PublicApplyPage() {
  const { jobSlug } = useParams();
  const [jobData, setJobData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [resumeFile, setResumeFile] = useState(null);
  const [consent, setConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const data = await getPublicJobBySlug(jobSlug);
        if (active) setJobData(data);
      } catch (err) {
        if (active) setLoadError(err.message || 'This job posting could not be found.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [jobSlug]);

  const handleFileChange = (e) => {
    setSubmitError('');
    const file = e.target.files?.[0];
    if (!file) {
      setResumeFile(null);
      return;
    }

    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      setResumeFile(null);
      setSubmitError('Only PDF (.pdf) and Word (.docx) files are accepted.');
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setResumeFile(null);
      setSubmitError('Resume file exceeds the 5 MB size limit.');
      return;
    }

    setResumeFile(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!resumeFile) {
      setSubmitError('Please attach your resume (PDF or DOCX).');
      return;
    }
    if (!consent) {
      setSubmitError('Please accept the candidate processing consent checkbox.');
      return;
    }

    const formData = new FormData();
    formData.append('fullName', fullName.trim());
    formData.append('email', email.trim());
    formData.append('phone', phone.trim());
    formData.append('consent', String(consent));
    formData.append('resume', resumeFile);

    setSubmitting(true);
    try {
      const app = await submitPublicApplication(jobSlug, formData);
      setReceipt(app);
    } catch (err) {
      setSubmitError(err.message || 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        <p className="mt-3 text-sm font-medium">Loading job posting...</p>
      </div>
    );
  }

  if (loadError || !jobData) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">Job Posting Unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">
            {loadError || 'This application link does not point to an active job posting.'}
          </p>
          <Link
            to="/"
            className="mt-6 inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Go to SmartHire AI
          </Link>
        </div>
      </div>
    );
  }

  const { job, applicationWindow } = jobData;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Simple public header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-base font-bold text-slate-900">
              SmartHire <span className="text-indigo-600">AI</span>
            </span>
          </Link>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            Candidate Application Portal
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-5">
          {/* Job Details Column */}
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 capitalize">
                <Briefcase className="h-3.5 w-3.5" />
                {job.experienceRequirement?.level} · {job.experienceRequirement?.minYears}
                {job.experienceRequirement?.maxYears
                  ? `–${job.experienceRequirement.maxYears}`
                  : '+'}{' '}
                yrs
              </div>
              <h1 className="mt-4 text-2xl font-bold text-slate-900">{job.title}</h1>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {job.description}
              </p>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Required Skills
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.requiredSkills?.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              {job.preferredSkills?.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Preferred Skills
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {job.preferredSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-500">
                <p className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  Opens: {new Date(job.openingDate).toLocaleString()}
                </p>
                <p className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  Closes: {new Date(job.closingDate).toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          {/* Application Form / Window Status Column */}
          <div className="lg:col-span-3">
            {applicationWindow?.state === 'upcoming' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
                <Clock className="mx-auto h-10 w-10 text-amber-600" />
                <h2 className="mt-4 text-xl font-bold text-slate-900">
                  Applications Not Open Yet
                </h2>
                <p className="mt-2 text-sm text-slate-700">
                  This role will begin accepting applications on{' '}
                  <strong>{new Date(job.openingDate).toLocaleString()}</strong>.
                </p>
              </div>
            ) : applicationWindow?.state === 'closed' ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <Lock className="mx-auto h-10 w-10 text-slate-500" />
                <h2 className="mt-4 text-xl font-bold text-slate-900">
                  Applications Closed
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  {applicationWindow.message ||
                    'The application window for this role has ended.'}
                </p>
              </div>
            ) : receipt ? (
              <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-2xl font-bold text-slate-900">
                  Application Received
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Thank you, <strong>{receipt.candidateDetails?.fullName}</strong>. Your resume has
                  been securely stored for <strong>{job.title}</strong>.
                </p>
                <div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                  <p>
                    <strong>Application ID:</strong>{' '}
                    <code className="rounded bg-white px-1.5 py-0.5">{receipt.id}</code>
                  </p>
                  <p>
                    <strong>Status:</strong> {receipt.applicationStatus}
                  </p>
                  <p>
                    <strong>Resume:</strong> {receipt.resume?.originalName} (
                    {Math.round((receipt.resume?.sizeBytes || 0) / 1024)} KB)
                  </p>
                  <p>
                    <strong>Submitted At:</strong> {new Date(receipt.submittedAt).toLocaleString()}
                  </p>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
              >
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-xl font-bold text-slate-900">Submit Your Application</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Complete all fields and upload your resume in PDF or DOCX format (max 5 MB).
                  </p>
                </div>

                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                    {submitError}
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rohan Verma"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rohan@example.com"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Resume (PDF or DOCX, max 5 MB)
                  </label>
                  <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30">
                    <Upload className="h-6 w-6 text-indigo-600" />
                    <span className="mt-2 text-sm font-medium text-slate-700">
                      {resumeFile ? resumeFile.name : 'Click to upload your resume'}
                    </span>
                    <span className="mt-1 text-xs text-slate-400">
                      {resumeFile
                        ? `${Math.round(resumeFile.size / 1024)} KB selected`
                        : 'Supports .pdf and .docx'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                  {resumeFile && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-emerald-700">
                      <FileText className="h-3.5 w-3.5" />
                      Ready to upload: {resumeFile.name}
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    I confirm that the information provided is accurate and consent to SmartHire AI
                    storing and evaluating my resume for this job application.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {submitting ? 'Submitting Application...' : 'Submit Application'}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
