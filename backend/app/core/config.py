import os
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")

if not SECRET_KEY:
    raise ValueError("SECRET_KEY is missing from .env file")

ALGORITHM = "HS256"

ACCESS_TOKEN_EXPIRE_MINUTES = 30
# Guest sessions are intentionally longer-lived than login tokens so a guest can
# return to their browser and keep using the same local conversation history.
GUEST_SESSION_EXPIRE_DAYS = int(os.getenv("GUEST_SESSION_EXPIRE_DAYS", "7"))
