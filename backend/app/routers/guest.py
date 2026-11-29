
from fastapi import APIRouter

from backend.app.core.security import create_guest_token


router = APIRouter(
    prefix="/guest",
    tags=["Guest"]
)


@router.post("/start")
def start_guest_session():
    return create_guest_token()
