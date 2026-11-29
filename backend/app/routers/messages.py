import httpx

from backend.app.services.ai_service import generate_ai_response
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from backend.app.database.connection import get_db
from backend.app.database.models import Message, Conversation, User
from backend.app.schemas.message import (
    MessageCreate,
    MessageResponse
)
from backend.app.core.security import get_current_guest_id, get_current_user
from sqlalchemy import func


router = APIRouter(
    prefix="/conversations",
    tags=["Messages"]
)


# CREATE MESSAGE

@router.post(
    "/{conversation_id}/messages",
    response_model=MessageResponse
)
async def create_message(
    conversation_id: int,
    message_data: MessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Check conversation ownership
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id
    ).first()

    if conversation is None:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found"
        )

    return await save_and_answer(db, conversation, message_data.content)



# GET ALL MESSAGES
@router.get(
    "/{conversation_id}/messages",
    response_model=list[MessageResponse]
)
def get_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id
    ).first()

    if conversation is None:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found"
        )

    return get_conversation_messages(db, conversation_id)


guest_router = APIRouter(
    prefix="/guest/conversations",
    tags=["Guest Messages"]
)


@guest_router.post("/{conversation_id}/messages", response_model=MessageResponse)
async def create_guest_message(
    conversation_id: int,
    message_data: MessageCreate,
    db: Session = Depends(get_db),
    guest_id: str = Depends(get_current_guest_id)
):
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id.is_(None),
        Conversation.guest_session_id == guest_id
    ).first()

    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")

    return await save_and_answer(db, conversation, message_data.content)


@guest_router.get("/{conversation_id}/messages", response_model=list[MessageResponse])
def get_guest_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    guest_id: str = Depends(get_current_guest_id)
):
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id.is_(None),
        Conversation.guest_session_id == guest_id
    ).first()

    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")

    return get_conversation_messages(db, conversation_id)


def get_conversation_messages(db: Session, conversation_id: int) -> list[Message]:
    return db.query(Message).filter(
        Message.conversation_id == conversation_id
    ).order_by(Message.created_at.asc(), Message.id.asc()).all()


async def save_and_answer(
    db: Session,
    conversation: Conversation,
    content: str
) -> Message:
    """Persist a user message, send the full owned history to Ollama, persist its reply."""
    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=content
    )
    db.add(user_message)

    if conversation.title == "New Chat":
        conversation.title = " ".join(content.split())[:60] or "New Chat"
    conversation.updated_at = func.now()
    db.commit()

    chat_history = [{
        "role": "system",
        "content": "You are Fake AI, a helpful and friendly AI assistant."
    }]
    chat_history.extend(
        {"role": message.role, "content": message.content}
        for message in get_conversation_messages(db, conversation.id)
    )

    try:
        ai_response = await generate_ai_response(chat_history)
    except (httpx.HTTPError, ValueError, KeyError):
        raise HTTPException(
            status_code=503,
            detail="AI service is currently unavailable"
        )

    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=ai_response
    )
    db.add(assistant_message)
    conversation.updated_at = func.now()
    db.commit()
    db.refresh(assistant_message)
    return assistant_message
