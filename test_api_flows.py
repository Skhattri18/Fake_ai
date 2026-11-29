"""Integration checks for Fake AI's protected conversation flows.

The test uses the configured PostgreSQL database. It creates uniquely named
temporary records and removes every record it creates before it exits. Ollama
is mocked here so API ownership and persistence can be tested deterministically.
"""
import uuid
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.app.database.connection import SessionLocal
from backend.app.database.models import Conversation, Message, User
from backend.app.main import app


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def cleanup_conversation(conversation_id: int | None) -> None:
    if conversation_id is None:
        return
    db = SessionLocal()
    try:
        db.query(Message).filter(Message.conversation_id == conversation_id).delete()
        db.query(Conversation).filter(Conversation.id == conversation_id).delete()
        db.commit()
    finally:
        db.close()


def run() -> None:
    guest_conversation_id = None
    user_conversation_id = None
    user_id = None
    client = TestClient(app)

    try:
        guest_one = client.post("/guest/start")
        assert guest_one.status_code == 200
        guest_one_token = guest_one.json()["access_token"]

        guest_two = client.post("/guest/start")
        assert guest_two.status_code == 200
        guest_two_token = guest_two.json()["access_token"]

        created = client.post(
            "/guest/conversations/",
            headers=auth_headers(guest_one_token),
            json={"title": "Guest test chat"}
        )
        assert created.status_code == 200, created.text
        guest_conversation_id = created.json()["id"]

        assert client.get(
            "/guest/conversations/", headers=auth_headers(guest_two_token)
        ).json() == []
        assert client.get(
            f"/guest/conversations/{guest_conversation_id}/messages",
            headers=auth_headers(guest_two_token)
        ).status_code == 404

        with patch(
            "backend.app.routers.messages.generate_ai_response",
            new=AsyncMock(return_value="Mocked Ollama reply")
        ):
            replied = client.post(
                f"/guest/conversations/{guest_conversation_id}/messages",
                headers=auth_headers(guest_one_token),
                json={"content": "Hello from the guest integration test"}
            )
        assert replied.status_code == 200, replied.text
        assert replied.json()["content"] == "Mocked Ollama reply"

        history = client.get(
            f"/guest/conversations/{guest_conversation_id}/messages",
            headers=auth_headers(guest_one_token)
        )
        assert history.status_code == 200
        assert [message["role"] for message in history.json()] == ["user", "assistant"]

        deleted = client.delete(
            f"/guest/conversations/{guest_conversation_id}",
            headers=auth_headers(guest_one_token)
        )
        assert deleted.status_code == 200
        db = SessionLocal()
        try:
            assert db.get(Conversation, guest_conversation_id) is None
            assert db.query(Message).filter(Message.conversation_id == guest_conversation_id).count() == 0
        finally:
            db.close()
        guest_conversation_id = None

        suffix = uuid.uuid4().hex[:12]
        registration = client.post("/users/register", json={
            "username": f"test_{suffix}",
            "email": f"test_{suffix}@example.com",
            "password": "temporary-test-password"
        })
        assert registration.status_code == 200, registration.text
        user_id = registration.json()["id"]

        login = client.post("/users/login", json={
            "email": f"test_{suffix}@example.com",
            "password": "temporary-test-password"
        })
        assert login.status_code == 200, login.text
        user_token = login.json()["access_token"]

        user_conversation = client.post(
            "/conversations/", headers=auth_headers(user_token), json={"title": "User test chat"}
        )
        assert user_conversation.status_code == 200, user_conversation.text
        user_conversation_id = user_conversation.json()["id"]

        assert client.get(
            f"/conversations/{user_conversation_id}/messages",
            headers=auth_headers(guest_two_token)
        ).status_code == 401

        with patch(
            "backend.app.routers.messages.generate_ai_response",
            new=AsyncMock(return_value="Mocked account reply")
        ):
            account_reply = client.post(
                f"/conversations/{user_conversation_id}/messages",
                headers=auth_headers(user_token),
                json={"content": "Hello from the account integration test"}
            )
        assert account_reply.status_code == 200, account_reply.text
        assert account_reply.json()["content"] == "Mocked account reply"

        deleted = client.delete(
            f"/conversations/{user_conversation_id}", headers=auth_headers(user_token)
        )
        assert deleted.status_code == 200
        user_conversation_id = None

        print("PASS: guest isolation, message persistence, history, and safe deletion")
    finally:
        cleanup_conversation(guest_conversation_id)
        cleanup_conversation(user_conversation_id)
        if user_id is not None:
            db = SessionLocal()
            try:
                db.query(User).filter(User.id == user_id).delete()
                db.commit()
            finally:
                db.close()


if __name__ == "__main__":
    run()
