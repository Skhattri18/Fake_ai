import os

from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise ValueError("SECRET_KEY is missing from .env file")

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise ValueError("DATABASE_URL is missing from .env file")

ALGORITHM = "HS256"

ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
# Guest sessions are intentionally longer-lived than login tokens so a guest can
# return to their browser and keep using the same local conversation history.
GUEST_SESSION_EXPIRE_DAYS = int(os.getenv("GUEST_SESSION_EXPIRE_DAYS", "7"))

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
OLLAMA_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "120"))

SYSTEM_PROMPT = os.getenv(
    "SYSTEM_PROMPT",
    "You are Fake AI, a helpful and friendly AI assistant. "
    "Format answers with Markdown when it helps readability.",
)
# Only the most recent messages are sent to the model, so long chats stay fast
# and within the model's context window.
MAX_HISTORY_MESSAGES = int(os.getenv("MAX_HISTORY_MESSAGES", "40"))
