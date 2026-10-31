# DRISHTI Backend — FastAPI & GitHub REST API Service

Backend API service for **DRISHTI** (AI-Powered GitHub Repository Explorer). Built with Python 3.10+, FastAPI, HTTPX, and Pydantic.

---

## Features

- **Repository URL Processing**: Validates and extracts `(owner, repo)` from full URLs (`https://github.com/owner/repo`), shorthand (`owner/repo`), SSH, `.git` suffixes, and branch sub-paths.
- **GitHub REST API Integration**: Retrieves live repository metadata (stars, forks, description, primary language, topics, default branch, creation and update dates).
- **Git Trees Hierarchy Retrieval**: Recursively retrieves files and directories via the Git Trees API, computes extension breakdowns, and safely filters out ignored directories (`node_modules`, `.git`, `dist`, `build`, `.next`, etc.).
- **Graceful Error Handling**: Maps GitHub status codes to appropriate HTTP responses (400 Bad URL, 404 Not Found, 403 Forbidden/Private, 429 Rate Limit Exceeded, 502 Upstream Error).
- **CORS Configured**: Pre-configured for local frontend communication (`http://localhost:3000`).

---

## Project Structure

```
backend/
├── app/
│   ├── __init__.py
│   ├── config.py             # Pydantic Settings & environment variables
│   ├── main.py               # FastAPI application & CORS setup
│   ├── models/
│   │   ├── __init__.py
│   │   └── repository.py     # Request/Response schemas & Pydantic models
│   ├── routes/
│   │   ├── __init__.py
│   │   └── repository.py     # /api/repositories/inspect route
│   └── services/
│       ├── __init__.py
│       └── github_service.py # GitHub REST API client & URL parser
├── tests/
│   ├── __init__.py
│   ├── conftest.py           # Pytest fixtures & in-memory ASGI client
│   ├── test_url_parsing.py   # Unit tests for URL parser
│   ├── test_routes.py        # Route tests with mocked GitHub responses
│   └── test_live.py          # Opt-in live GitHub API verification test
├── .env.example
├── pytest.ini
└── requirements.txt
```

---

## Setup & Running Locally

### 1. Create and Activate Virtual Environment

```bash
cd backend
python -m venv .venv

# On Windows (PowerShell):
.venv\Scripts\Activate.ps1

# On macOS/Linux:
source .venv/bin/activate
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Configure Environment Variables (Optional)

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

To increase unauthenticated rate limits (60 req/hr) to authenticated limits (5,000 req/hr), add a GitHub Personal Access Token (`read:packages` or public repo access) to `.env`:

```env
GITHUB_TOKEN=ghp_your_personal_access_token_here
PORT=8000
HOST=0.0.0.0
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

### 4. Start the FastAPI Server

```bash
uvicorn app.main:app --reload --port 8000
```

The interactive OpenAPI docs are accessible at:
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`
- Health Check: `http://localhost:8000/health`

---

## Running Tests

Run the full test suite:

```bash
pytest -v
```

To run against live `api.github.com`:

```bash
RUN_LIVE_TESTS=1 pytest -v -k "test_live"
```

