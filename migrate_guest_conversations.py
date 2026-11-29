"""Idempotent PostgreSQL migration for guest-owned conversations.

Run this once only if the database has not already received these columns.
It is safe to run again: PostgreSQL skips the already-existing column/index.
"""
from sqlalchemy import text

from backend.app.database.connection import engine


with engine.begin() as connection:
    connection.execute(text(
        "ALTER TABLE conversations ALTER COLUMN user_id DROP NOT NULL"
    ))
    connection.execute(text(
        "ALTER TABLE conversations "
        "ADD COLUMN IF NOT EXISTS guest_session_id VARCHAR(36)"
    ))
    connection.execute(text(
        "CREATE INDEX IF NOT EXISTS ix_conversations_guest_session_id "
        "ON conversations (guest_session_id)"
    ))

print("Guest conversation migration completed successfully.")
