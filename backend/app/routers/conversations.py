from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.app.core.security import get_current_guest_id, get_current_user
from backend.app.database.connection import get_db
from backend.app.database.models import User
from backend.app.schemas.conversation import (
    ConversationCreate,
    ConversationResponse,
    ConversationUpdate,
)
from backend.app.services import conversation_service as service
from backend.app.services.conversation_service import Owner


def user_owner(current_user: User = Depends(get_current_user)) -> Owner:
    return Owner(user_id=current_user.id)


def guest_owner(guest_id: str = Depends(get_current_guest_id)) -> Owner:
    return Owner(guest_id=guest_id)


def build_router(prefix: str, tag: str, owner_dependency) -> APIRouter:
    """Registered users and guests share the same conversation API shape."""
    router = APIRouter(prefix=prefix, tags=[tag])

    @router.post("/", response_model=ConversationResponse)
    def create_conversation(
        conversation_data: ConversationCreate | None = None,
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        title = conversation_data.title if conversation_data else "New Chat"
        return service.create_conversation(db, owner, title)

    @router.get("/", response_model=list[ConversationResponse])
    def get_conversations(
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        return service.list_conversations(db, owner)

    @router.patch("/{conversation_id}", response_model=ConversationResponse)
    def rename_conversation(
        conversation_id: int,
        conversation_data: ConversationUpdate,
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        conversation = service.get_owned_conversation(db, owner, conversation_id)
        return service.rename_conversation(db, conversation, conversation_data.title)

    @router.delete("/{conversation_id}")
    def delete_conversation(
        conversation_id: int,
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        conversation = service.get_owned_conversation(db, owner, conversation_id)
        service.delete_conversation_with_messages(db, conversation)
        return {"message": "Conversation deleted successfully"}

    return router


router = build_router("/conversations", "Conversations", user_owner)
guest_router = build_router("/guest/conversations", "Guest Conversations", guest_owner)
