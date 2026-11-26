# SmartHire AI — Phase 1 Project Foundation

SmartHire AI is an intelligent recruitment and candidate evaluation platform built with a clean three-tier architecture:

- **Frontend (`frontend/`)**: React + Vite + Tailwind CSS + React Router + Axios (deployed on **Vercel**)
- **Backend (`backend/`)**: Node.js + Express (ES Modules) + Mongoose + MongoDB (deployed on **Render**)
- **AI Service (`ai-service/`)**: Python FastAPI + LangGraph-ready microservice (deployed on **Render**)

---

## Project Structure

```text
SmartHire-AI/
├── .gitignore
├── render.yaml
├── README.md
├── frontend/
│   ├── .env.example
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vercel.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       ├── main.jsx
│       ├── components/
│       │   ├── Navbar.jsx
│       │   ├── StatusBadge.jsx
│       │   └── SystemHealthPanel.jsx
│       ├── layouts/
│       │   └── DashboardLayout.jsx
│       ├── pages/
│       │   ├── DashboardOverview.jsx
│       │   ├── DashboardPlaceholder.jsx
│       │   └── LandingPage.jsx
│       └── services/
│           ├── apiClient.js
│           └── healthService.js
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   └── src/
│       ├── app.js
│       ├── server.js
│       ├── config/
│       │   ├── db.js
│       │   └── env.js
│       ├── middleware/
│       │   └── errorHandler.js
│       ├── routes/
│       │   └── healthRoutes.js
│       └── services/
│           └── aiServiceClient.js
└── ai-service/
    ├── .env.example
    ├── .gitignore
    ├── requirements.txt
    └── app/
        ├── __init__.py
        ├── main.py
        ├── api/
        │   ├── __init__.py
        │   └── routes/
        │       ├── __init__.py
        │       └── health.py
        └── core/
            ├── __init__.py
            └── config.py
```

---

## Prerequisites

- **Node.js** `>= 18.x` and **npm**
- **Python** `3.11+` (tested with `3.12.3`)
- **MongoDB** (local `mongod` or a free **MongoDB Atlas** cluster URI)

---

## Local Installation

### 1. Python AI Service (`ai-service`)

```bash
cd SmartHire-AI/ai-service
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

### 2. Node.js Backend (`backend`)

```bash
cd SmartHire-AI/backend
npm install
cp .env.example .env
```

Update `backend/.env` with your MongoDB connection string (`MONGODB_URI`) if using MongoDB Atlas instead of local MongoDB.

### 3. React Frontend (`frontend`)

```bash
cd SmartHire-AI/frontend
npm install
cp .env.example .env
```

---

## Running Locally

Open three terminals (one per service):

**Terminal 1 — FastAPI AI Service (port `8000`):**
```bash
cd SmartHire-AI/ai-service
# Activate virtual environment first
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**Terminal 2 — Node.js Express Backend (port `5000`):**
```bash
cd SmartHire-AI/backend
npm run dev
```

**Terminal 3 — React Vite Frontend (port `5173`):**
```bash
cd SmartHire-AI/frontend
npm run dev
```

Open `http://localhost:5173` in your browser and visit `/dashboard` to verify live `React -> Node.js -> FastAPI` and `MongoDB` status.

---

## API Endpoints

### Health & Connectivity (Phase 1)
| Service | Method & Path | Description |
| :--- | :--- | :--- |
| FastAPI AI Service | `GET /health` | Returns AI service status, Python version, and LangGraph readiness |
| Node.js Backend | `GET /api/health` | Returns backend uptime, MongoDB connection status, and FastAPI `/health` check |
| Node.js Backend | `GET /api/health/ai` | Directly verifies FastAPI communication (returns `502` on upstream failure) |

### HR Authentication (Phase 2)
| Method & Path | Access | Description |
| :--- | :--- | :--- |
| `POST /api/auth/register` | Public | Register HR account (`bcryptjs` password hash + JWT response) |
| `POST /api/auth/login` | Public | Authenticate HR credentials and issue JWT |
| `POST /api/auth/logout` | Protected (`Bearer`) | Revokes active JWT sessions by incrementing `tokenVersion` |
| `GET /api/auth/me` | Protected (`Bearer`) | Returns authenticated HR profile (password never exposed) |

### Job Management (Phase 2)
| Method & Path | Access | Description |
| :--- | :--- | :--- |
| `POST /api/jobs` | Protected (`HR`) | Create job with required skills and weights totaling `100` |
| `GET /api/jobs` | Protected (`HR`) | List jobs owned by the authenticated HR (`?status=`, `?search=`) |
| `GET /api/jobs/:id` | Protected (`Owner HR`) | View a single job owned by the authenticated HR |
| `PUT /api/jobs/:id` | Protected (`Owner HR`) | Update job fields and re-validate skill weights (`= 100`) & dates |
| `PATCH /api/jobs/:id/publish` | Protected (`Owner HR`) | Transition job status to `published` |
| `PATCH /api/jobs/:id/close` | Protected (`Owner HR`) | Transition job status to `closed` |
| `GET /api/jobs/public/:slug` | Public | Read-only lookup for published/closed jobs with `applicationWindow` state |

### Candidate Applications & Resume Storage (Phase 3)
| Method & Path | Access | Description |
| :--- | :--- | :--- |
| `POST /api/applications/apply/:jobSlug` | Public | Submit application (`multipart/form-data`, PDF/DOCX <= 5 MB, consent required) |
| `GET /api/applications` | Protected (`HR`) | List applications across the authenticated HR's jobs (`?jobId=`, `?status=`, `?search=`) |
| `GET /api/applications/job/:jobId` | Protected (`Owner HR`) | List applications submitted for a specific job |
| `GET /api/applications/:id/resume` | Protected (`Owner HR`) | Securely download candidate resume from storage |

### Resume Processing & RAG (Phase 4)
| Service & Endpoint | Access | Description |
| :--- | :--- | :--- |
| Backend `POST /api/applications/:id/process` | Protected (`Owner HR`) | Issues a short-lived authorized resume reference and triggers FastAPI parsing, chunking, ChromaDB indexing, and extraction |
| Backend `POST /api/applications/:id/evidence` | Protected (`Owner HR`) | Queries candidate- and job-isolated RAG evidence chunks |
| Backend `GET /api/applications/internal/:id/resume` | Internal (`X-AI-Service-Key` + `X-Resume-Token`) | Streams authorized resume bytes to FastAPI (never exposes raw OS paths) |
| FastAPI `POST /api/v1/applications/process` | Internal (`X-AI-Service-Key`) | Fetches resume via authorized HTTP(S) reference, parses PDF/DOCX, chunks, embeds, stores in ChromaDB, and extracts structured JSON via LangChain + Groq |
| FastAPI `POST /api/v1/rag/query` | Internal (`X-AI-Service-Key`) | Retrieves evidence filtered strictly by `candidateId` and `jobId` |

### LangGraph Evaluation Engine (Phase 5)
| Service & Endpoint | Access | Description |
| :--- | :--- | :--- |
| Backend `POST /api/applications/:id/evaluate` | Protected (`Owner HR`) | Non-blocking (`202 Accepted`) trigger for 6-node LangGraph evaluation |
| Backend `GET /api/applications/:id/evaluation` | Protected (`Owner HR`) | Retrieve persisted per-skill evaluation, final weighted score, and node trace |
| Backend `POST /api/jobs/:id/evaluate-all` | Protected (`Owner HR`) | Run controlled-concurrency parallel LangGraph evaluation across all job applicants |
| Backend `POST /api/applications/internal/:id/evaluation-result` | Internal (`X-AI-Service-Key` + `X-Evaluation-Token`) | Persists async FastAPI LangGraph results into MongoDB |
| FastAPI `POST /api/v1/evaluations/run` | Internal (`X-AI-Service-Key`) | Execute 6-node LangGraph evaluation workflow synchronously |
| FastAPI `POST /api/v1/evaluations/start` | Internal (`X-AI-Service-Key`) | Queue non-blocking background LangGraph evaluation (`202 Accepted`) |
| FastAPI `POST /api/v1/evaluations/batch` | Internal (`X-AI-Service-Key`) | Evaluate multiple candidates in parallel with `asyncio.Semaphore` concurrency |
| FastAPI `GET /api/v1/evaluations/:runId` | Internal (`X-AI-Service-Key`) | Check background evaluation status and result |

### HR Evaluation Dashboard, Ranking & Shortlisting (Phase 6)
| Method & Path | Access | Description |
| :--- | :--- | :--- |
| `GET /api/applications/summary` | Protected (`HR`) | Returns total, evaluated, pending, failed, and manual-review counts |
| `GET /api/jobs/:id/evaluations` | Protected (`Owner HR`) | Returns summary counts, competition-ranked candidates, unranked candidates, and confirmed shortlist |
| `POST /api/jobs/:id/shortlist/preview` | Protected (`Owner HR`) | Previews top `K` candidates and detects cutoff ties without arbitrary tie-breaking |
| `POST /api/jobs/:id/shortlist/confirm` | Protected (`Owner HR`) | Persists HR-confirmed shortlist decision in MongoDB without rejecting other candidates |

### Excel Reporting (Phase 7)
| Service & Endpoint | Access | Description |
| :--- | :--- | :--- |
| Backend `GET /api/jobs/:id/export/excel` | Protected (`Owner HR`) | Streams a 4-sheet `.xlsx` recruitment report for the job |
| FastAPI `POST /api/v1/reports/excel` | Internal (`X-AI-Service-Key`) | Generates `.xlsx` workbook via `openpyxl` (`Selected Candidates`, `All Evaluations`, `Skill-wise Evaluation`, `Recruitment Summary`) |

**Duplicate Application Policy:** One application per normalized candidate email address (case-insensitive) per job posting. Duplicate attempts return `409 Conflict` (`DUPLICATE_APPLICATION`); candidates may apply to other open jobs using the same email.

---

## System Architecture

```mermaid
flowchart LR
  C["Candidate Browser<br/>(/apply/:jobSlug)"] --> FE["React + Vite Frontend<br/>(Vercel)"]
  HR["HR Recruiter Browser<br/>(/dashboard/*)"] --> FE
  FE -->|"HTTPS + Bearer JWT / Multipart"| BE["Node.js + Express API<br/>(Render)"]
  BE -->|"Mongoose ODM"| DB[("MongoDB Atlas")]
  BE -->|"Persistent Resume Storage"| S3[("S3 / R2 or<br/>Render Persistent Disk")]
  BE -->|"X-AI-Service-Key + Signed Fetch Token"| AI["Python FastAPI + LangGraph<br/>(Render)"]
  AI -->|"GET /internal/:id/resume"| BE
  AI -->|"SentenceTransformers + RAG"| VDB[("ChromaDB<br/>Cloud / HTTP / Disk")]
  AI -->|"LangChain Structured Output"| GROQ["Groq LLM API"]
```

---

## LangGraph Evaluation Workflow

```mermaid
flowchart TD
  S(["START"]) --> N1["1. Resume Processing Node<br/>(Parse PDF/DOCX, Chunk, Embed, ChromaDB)"]
  N1 -->|"OCR_REQUIRED / Parse Error"| N6["6. Final Evaluation Node"]
  N1 -->|"Success"| N2["2. Resume Extraction Node<br/>(Structured Profile + ChromaDB Evidence)"]
  N2 --> N3["3. Candidate Evaluation Node<br/>(Groq LLM Rubric per Skill)"]
  N3 --> N4["4. Output Validation Node<br/>(Schema, Skills, Rubric Map, Grounding)"]
  N4 -->|"Invalid & retries < max"| N3
  N4 -->|"Invalid & retries exhausted"| N6
  N4 -->|"Valid"| N5["5. Scoring Node<br/>(SUM(Skill Score * Weight / 100))"]
  N5 --> N6 --> E(["END"])
```

---

## MongoDB Database Schema

- **`users` (`User`):** `name`, `email` (unique), `password` (bcrypt hash, `select: false`), `company`, `role` (`hr` | `admin`), `tokenVersion` (for JWT logout revocation), `timestamps`.
- **`jobs` (`Job`):** `hrId` (ref `User`), `title`, `description`, `experienceRequirement` (`minYears`, `maxYears`, `level`, `summary`), `requiredSkills`, `preferredSkills`, `skillWeights` (`[{ skill, weight }]` totaling `100`), `openingDate`, `closingDate`, `status` (`draft` | `published` | `closed`), `slug` (unique), `timestamps`.
- **`candidates` (`Candidate`):** `fullName`, `email` (unique), `phone`, `timestamps`.
- **`applications` (`Application`):** `jobId` (ref `Job`), `hrId` (ref `User`), `candidateId` (ref `Candidate`), `candidateDetails`, `consentAccepted`, `consentTimestamp`, `resume` (`{ provider, storageKey, originalName, mimeType, sizeBytes }`), `applicationStatus` (`submitted` | `under_review` | `shortlisted` | `rejected`), `hrDecision`, `processingStatus`, `extractedProfile`, `ragMetadata`, `evaluationStatus` (`pending` | `queued` | `in_progress` | `completed` | `manual_review` | `failed`), `evaluationResult` (`finalScore`, `manualReviewRequired`, `skillEvaluation`, `rubricUsed`, `retryCount`, `validationErrors`, `nodeTrace`, `evaluatedAt`), `submittedAt`, unique indexes `{ jobId, candidateDetails.email }` and `{ jobId, candidateId }`.
- **`shortlists` (`Shortlist`):** `jobId` (unique ref `Job`), `hrId` (ref `User`), `requestedCount`, `cutoffScore`, `hadTieAtCutoff`, `selectedApplicationIds`, `tiedApplicationIds`, `notes`, `confirmedBy`, `confirmedAt`, `timestamps`.

### Running Automated Tests
```bash
# Node.js Backend (Phases 2–7)
cd SmartHire-AI/backend
npm test

# Python FastAPI AI Service (Phases 4–7)
cd ../ai-service
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Environment Variables

### `frontend/.env`
| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Base URL of the Node.js backend | `http://localhost:5000` |

### `backend/.env`
| Variable | Description | Example |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime environment | `development` / `production` |
| `PORT` | HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/smarthire_ai` |
| `JWT_SECRET` | Secret used to sign/verify JWTs (required in production) | `openssl rand -hex 32` |
| `JWT_EXPIRES_IN` | JWT expiration window | `7d` |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins | `http://localhost:5173` |
| `AI_SERVICE_URL` | Base URL of FastAPI service | `http://127.0.0.1:8000` |
| `AI_SERVICE_TIMEOUT_MS` | Health-check timeout for AI service requests in ms | `5000` |
| `AI_PROCESS_TIMEOUT_MS` | Resume processing timeout in ms | `60000` |
| `AI_SERVICE_INTERNAL_KEY` | Shared secret sent in `X-AI-Service-Key` header | _(secret)_ |
| `BACKEND_PUBLIC_URL` | Base URL FastAPI uses to fetch authorized resumes | `http://127.0.0.1:5000` |
| `STORAGE_PROVIDER` | Resume storage backend (`local` or `s3`) | `local` |
| `STORAGE_LOCAL_DIR` | Directory for local/Render persistent disk storage | `./storage/resumes` |
| `MAX_RESUME_SIZE_MB` | Maximum resume upload size in MB | `5` |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | S3-compatible bucket config (when `STORAGE_PROVIDER=s3`) | `smarthire-resumes` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3 credentials (never commit secrets) | _(secret)_ |

### `ai-service/.env`
| Variable | Description | Example |
| :--- | :--- | :--- |
| `APP_NAME` | Service display name | `SmartHire AI Service` |
| `ENVIRONMENT` | Runtime environment | `development` / `production` |
| `HOST` | Bind host | `0.0.0.0` |
| `PORT` | Bind port | `8000` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:5000,http://localhost:5173` |
| `INTERNAL_API_KEY` | Must match backend `AI_SERVICE_INTERNAL_KEY` | _(secret)_ |
| `ALLOWED_RESUME_HOSTS` | Allowed hostnames for authorized resume download URLs | `127.0.0.1,localhost` |
| `EMBEDDING_MODEL_NAME` | Sentence Transformers embedding model | `sentence-transformers/all-MiniLM-L6-v2` |
| `CHROMA_MODE` | Storage mode: `persistent` (mounted disk), `http`, or `cloud` | `persistent` |
| `CHROMA_PERSIST_DIR` | Directory for persistent ChromaDB storage (use mounted disk path in prod) | `./data/chroma` |
| `CHROMA_HOST` / `CHROMA_PORT` / `CHROMA_SSL` | Remote ChromaDB server host settings (`CHROMA_MODE=http`) | `chroma.example.com` |
| `CHROMA_API_KEY` / `CHROMA_TENANT` / `CHROMA_DATABASE` | Chroma Cloud / token auth settings (`CHROMA_MODE=cloud` or `http`) | _(secret)_ |
| `CHROMA_COLLECTION_NAME` | ChromaDB collection name | `resume_evidence` |
| `GROQ_API_KEY` | Groq API key for LangChain extraction & evaluation | _(secret)_ |
| `GROQ_MODEL` | Groq model identifier | `llama-3.3-70b-versatile` |
| `EVALUATION_MAX_RETRIES` | Max validation retries before marking manual review | `2` |
| `EVALUATION_MAX_CONCURRENCY` | Max parallel LangGraph evaluations | `4` |
| `OPENAI_API_KEY` | Optional OpenAI API key (Phase 2+, keep secret) | _(empty)_ |
| `LANGGRAPH_TRACING` | Enable LangGraph tracing | `false` |

---

## Deployment Preparation

### Frontend — Vercel
- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** Configured in `frontend/vercel.json`
- **Environment Variable:** Set `VITE_API_BASE_URL` to your deployed Render backend URL (e.g., `https://smarthire-backend.onrender.com`).

### Backend — Render (Node.js Web Service)
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:** `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `CORS_ORIGIN` (your Vercel URL), `AI_SERVICE_URL` (your Render FastAPI URL).

### AI Service — Render (Python Web Service)
- **Root Directory:** `ai-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`
- **Environment Variables:** `ENVIRONMENT=production`, `PYTHON_VERSION=3.12.3`, `CORS_ORIGINS`.

> A root [`render.yaml`](./render.yaml) blueprint is also included for deploying both Render services together.
