from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.database.connection import get_db
from backend.app.database.models import Conversation, Message, User
from backend.app.schemas.conversation import (
    ConversationCreate,
    ConversationResponse
)
from backend.app.core.security import get_current_guest_id, get_current_user


router = APIRouter(
    prefix="/conversations",
    tags=["Conversations"]
)


@router.post("/", response_model=ConversationResponse)
def create_conversation(
    conversation_data: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_conversation = Conversation(
        user_id=current_user.id,
        title=conversation_data.title
    )

    db.add(new_conversation)
    db.commit()
    db.refresh(new_conversation)

    return new_conversation
@router.get("/", response_model=list[ConversationResponse])
def get_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    conversations = db.query(Conversation).filter(
        Conversation.user_id == current_user.id
    ).order_by(
        Conversation.updated_at.desc()
    ).all()

    return conversations
@router.delete("/{conversation_id}")
def delete_conversation(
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

    delete_conversation_with_messages(db, conversation)

    return {
        "message": "Conversation deleted successfully"
    }

# GUEST CONVERSATIONS

guest_router = APIRouter(
    prefix="/guest/conversations",
    tags=["Guest Conversations"]
)


@guest_router.post("/", response_model=ConversationResponse)
def create_guest_conversation(
    conversation_data: ConversationCreate | None = None,
    db: Session = Depends(get_db),
    guest_id: str = Depends(get_current_guest_id)
):
    new_conversation = Conversation(
        user_id=None,
        guest_session_id=guest_id,
        title=conversation_data.title if conversation_data else "New Chat"
    )

    db.add(new_conversation)
    db.commit()
    db.refresh(new_conversation)

    return new_conversation


@guest_router.get("/", response_model=list[ConversationResponse])
def get_guest_conversations(
    db: Session = Depends(get_db),
    guest_id: str = Depends(get_current_guest_id)
):
    conversations = db.query(Conversation).filter(
        Conversation.user_id.is_(None),
        Conversation.guest_session_id == guest_id
    ).order_by(
        Conversation.updated_at.desc()
    ).all()

    return conversations


@guest_router.delete("/{conversation_id}")
def delete_guest_conversation(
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
        raise HTTPException(
            status_code=404,
            detail="Conversation not found"
        )

    delete_conversation_with_messages(db, conversation)

    return {"message": "Guest conversation deleted successfully"}


def delete_conversation_with_messages(db: Session, conversation: Conversation) -> None:
    """Delete dependent messages explicitly so this is safe on existing databases.

    New databases also receive an ON DELETE CASCADE foreign key, but explicit
    deletion keeps this route compatible with the project's already-migrated
    schema.
    """
    try:
        db.query(Message).filter(
            Message.conversation_id == conversation.id
        ).delete(synchronize_session=False)
        db.delete(conversation)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not delete the conversation"
        )
