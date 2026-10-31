# DRISHTI — AI-Powered GitHub Repository Explorer

DRISHTI is a developer platform designed to unpack GitHub codebases, inspect architectural topologies, examine dependency structures, and interrogate code patterns.

---

## Architecture Overview

- **Frontend**: Next.js 16 (App Router, Turbopack, Tailwind CSS v4, Lucide Icons, TypeScript).
- **Backend**: Python 3.10+, FastAPI, HTTPX, Pydantic v2, Uvicorn.
- **External Integration**: Official GitHub REST API (v2022-11-28) with Git Trees API.

---

## Local Development Setup

To run the complete application locally, start both the backend and frontend servers in separate terminals.

### 1. Start the Backend (FastAPI)

```bash
# Navigate to the backend directory
cd backend

# Create and activate Python virtual environment
python -m venv .venv
# On Windows PowerShell:
.venv\Scripts\Activate.ps1
# On macOS/Linux:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# (Optional) Add your GitHub Token for 5,000 req/hr rate limits
cp .env.example .env

# Run FastAPI backend with auto-reload
uvicorn app.main:app --reload --port 8000
```

The backend will be available at `http://localhost:8000`.
- API Health Check: `http://localhost:8000/health`
- Swagger Documentation: `http://localhost:8000/docs`

### 2. Start the Frontend (Next.js)

In a second terminal:

```bash
# Navigate to the frontend directory
cd frontend

# Install Node dependencies (if not already installed)
npm install

# Start Next.js development server
npm run dev
```

The frontend dashboard will be available at `http://localhost:3000`.

---

## Testing

### Backend Test Suite
```bash
cd backend
.venv\Scripts\python -m pytest -v
```

### Frontend Typecheck & Build
```bash
cd frontend
npm run lint
npm run build
```
