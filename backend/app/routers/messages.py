import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.config import MAX_HISTORY_MESSAGES, SYSTEM_PROMPT
from backend.app.database.connection import get_db
from backend.app.database.models import Conversation, Message
from backend.app.routers.conversations import guest_owner, user_owner
from backend.app.schemas.message import MessageCreate, MessageResponse
from backend.app.services.ai_service import generate_ai_response
from backend.app.services.conversation_service import Owner, get_owned_conversation

logger = logging.getLogger(__name__)


def build_router(prefix: str, tag: str, owner_dependency) -> APIRouter:
    router = APIRouter(prefix=prefix, tags=[tag])

    @router.post("/{conversation_id}/messages", response_model=MessageResponse)
    async def create_message(
        conversation_id: int,
        message_data: MessageCreate,
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        conversation = get_owned_conversation(db, owner, conversation_id)
        return await save_and_answer(db, conversation, message_data.content)

    @router.get("/{conversation_id}/messages", response_model=list[MessageResponse])
    def get_messages(
        conversation_id: int,
        db: Session = Depends(get_db),
        owner: Owner = Depends(owner_dependency),
    ):
        conversation = get_owned_conversation(db, owner, conversation_id)
        return get_conversation_messages(db, conversation.id)

    return router


def get_conversation_messages(db: Session, conversation_id: int) -> list[Message]:
    return db.query(Message).filter(
        Message.conversation_id == conversation_id
    ).order_by(Message.created_at.asc(), Message.id.asc()).all()


def build_chat_history(messages: list[Message]) -> list[dict]:
    recent = messages[-MAX_HISTORY_MESSAGES:] if MAX_HISTORY_MESSAGES > 0 else messages
    return [{"role": "system", "content": SYSTEM_PROMPT}] + [
        {"role": message.role, "content": message.content} for message in recent
    ]


async def save_and_answer(db: Session, conversation: Conversation, content: str) -> Message:
    """Persist a user message, send the recent owned history to Ollama, persist its reply."""
    db.add(Message(conversation_id=conversation.id, role="user", content=content))

    if conversation.title == "New Chat":
        conversation.title = " ".join(content.split())[:60] or "New Chat"
    conversation.updated_at = func.now()
    db.commit()

    chat_history = build_chat_history(get_conversation_messages(db, conversation.id))

    try:
        ai_response = await generate_ai_response(chat_history)
    except (httpx.HTTPError, ValueError, KeyError) as error:
        logger.warning("AI service request failed: %s", error)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is currently unavailable. Is Ollama running?",
        )

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=ai_response,
    )
    db.add(assistant_message)
    conversation.updated_at = func.now()
    db.commit()
    db.refresh(assistant_message)
    return assistant_message


router = build_router("/conversations", "Messages", user_owner)
guest_router = build_router("/guest/conversations", "Guest Messages", guest_owner)
