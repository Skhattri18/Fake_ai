from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.database.models import Conversation, Message


class Owner:
    """The owner of a conversation: a registered user or a guest session."""

    def __init__(self, user_id: int | None = None, guest_id: str | None = None):
        if (user_id is None) == (guest_id is None):
            raise ValueError("Exactly one of user_id or guest_id is required")
        self.user_id = user_id
        self.guest_id = guest_id

    def filter(self, query):
        if self.user_id is not None:
            return query.filter(Conversation.user_id == self.user_id)
        return query.filter(
            Conversation.user_id.is_(None),
            Conversation.guest_session_id == self.guest_id,
        )

    def new_conversation(self, title: str) -> Conversation:
        return Conversation(
            user_id=self.user_id,
            guest_session_id=self.guest_id,
            title=title,
        )


def list_conversations(db: Session, owner: Owner) -> list[Conversation]:
    return owner.filter(db.query(Conversation)).order_by(
        Conversation.updated_at.desc(), Conversation.id.desc()
    ).all()


def get_owned_conversation(db: Session, owner: Owner, conversation_id: int) -> Conversation:
    conversation = owner.filter(
        db.query(Conversation).filter(Conversation.id == conversation_id)
    ).first()

    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return conversation


def create_conversation(db: Session, owner: Owner, title: str) -> Conversation:
    conversation = owner.new_conversation(title)
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


def rename_conversation(db: Session, conversation: Conversation, title: str) -> Conversation:
    conversation.title = title
    db.commit()
    db.refresh(conversation)
    return conversation


def delete_conversation_with_messages(db: Session, conversation: Conversation) -> None:
    """Delete dependent messages explicitly so this is safe on existing databases.

    New databases also receive an ON DELETE CASCADE foreign key, but explicit
    deletion keeps this compatible with the project's already-migrated schema.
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
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not delete the conversation",
        )
