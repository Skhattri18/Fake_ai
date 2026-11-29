from backend.app.routers import guest
from fastapi.middleware.cors import CORSMiddleware
from backend.app.routers import messages
from backend.app.routers import users
from backend.app.routers import conversations
from sqlalchemy import text
from fastapi import FastAPI, Depends
from sqlalchemy.orm import Session

from backend.app.database.connection import get_db

app = FastAPI(
    title="Fake AI",
    description="Our personal AI chat application",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500"
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(users.router)
app.include_router(conversations.router)
app.include_router(messages.router)
app.include_router(guest.router)
app.include_router(conversations.guest_router)
app.include_router(messages.guest_router)

@app.get("/")
def home():
    return {
        "message": "Welcome to Fake AI!",
        "status": "Backend is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }


@app.get("/db-test")
def database_test(db: Session = Depends(get_db)):
    result = db.execute(text("SELECT version()"))

    database_version = result.fetchone()[0]

    return {
        "message": "Database connected successfully!",
        "database_version": database_version
    }
