from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.database.connection import get_db
from backend.app.core.config import OLLAMA_MODEL
from backend.app.routers import conversations, guest, messages, users
from backend.app.services.ai_service import is_ai_available

app = FastAPI(
    title="Fake AI",
    description="Our personal AI chat application",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    # Any local dev server (e.g. `python -m http.server 5500`) may call the API.
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(guest.router)
app.include_router(conversations.router)
app.include_router(conversations.guest_router)
app.include_router(messages.router)
app.include_router(messages.guest_router)


@app.get("/")
def home():
    return {"message": "Welcome to Fake AI!", "status": "Backend is running"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/health/ai")
async def ai_health():
    return {"model": OLLAMA_MODEL, "available": await is_ai_available()}


@app.get("/db-test")
def database_test(db: Session = Depends(get_db)):
    database_version = db.execute(text("SELECT version()")).scalar_one()
    return {
        "message": "Database connected successfully!",
        "database_version": database_version,
    }
