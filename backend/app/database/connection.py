import os

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from backend.app.core.config import DATABASE_URL

engine = create_engine(
    DATABASE_URL,
    # Reconnect transparently if PostgreSQL restarted while the app was idle.
    pool_pre_ping=True,
    # Avoid logging SQL parameters (which may contain message text or password
    # hashes) unless a developer explicitly enables it for local debugging.
    echo=os.getenv("SQL_ECHO", "false").lower() == "true",
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
