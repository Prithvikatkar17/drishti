from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app import __version__
from app.config import settings
from app.routes.repository import router as repository_router

app = FastAPI(
    title="DRISHTI API Engine",
    description="Backend API for DRISHTI — GitHub Repository Exploration and Architectural Analysis",
    version=__version__,
    docs_url="/docs",
    redoc_url="/redoc",
)

# Configure CORS for local development and frontend access
origins = [origin.strip() for origin in settings.CORS_ORIGINS if origin.strip()]
if not origins:
    origins = ["http://localhost:3000", "http://127.0.0.1:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins + ["*"] if "*" not in origins else origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Health check endpoint
@app.get("/health", tags=["System"], summary="Health check endpoint")
async def health_check():
    return {
        "status": "ok",
        "service": "drishti-backend",
        "version": __version__,
        "github_token_configured": bool(settings.GITHUB_TOKEN and settings.GITHUB_TOKEN.strip()),
        "llm_configured": bool(settings.gemini_api_key and settings.gemini_api_key.strip()),
    }

# Register API routes
app.include_router(repository_router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=True,
    )

