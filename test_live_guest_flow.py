"""Optional live smoke test for the already-running Fake AI server.

It uses the real Ollama service and removes the guest conversation it creates.
Run only while the application's existing Uvicorn server is listening on 8000.
"""
import httpx


BASE_URL = "http://127.0.0.1:8000"


def run() -> None:
    conversation_id = None
    headers = None
    with httpx.Client(base_url=BASE_URL, timeout=150.0) as client:
        try:
            session = client.post("/guest/start")
            session.raise_for_status()
            headers = {"Authorization": f"Bearer {session.json()['access_token']}"}

            created = client.post(
                "/guest/conversations/",
                headers=headers,
                json={"title": "Temporary live guest test"}
            )
            created.raise_for_status()
            conversation_id = created.json()["id"]

            response = client.post(
                f"/guest/conversations/{conversation_id}/messages",
                headers=headers,
                json={"content": "Reply with one short greeting."}
            )
            response.raise_for_status()
            assert response.json()["role"] == "assistant"
            assert response.json()["content"].strip()

            history = client.get(
                f"/guest/conversations/{conversation_id}/messages",
                headers=headers
            )
            history.raise_for_status()
            assert [item["role"] for item in history.json()] == ["user", "assistant"]
        finally:
            if conversation_id is not None and headers is not None:
                deleted = client.delete(
                    f"/guest/conversations/{conversation_id}", headers=headers
                )
                deleted.raise_for_status()

    print("PASS: live guest create, Ollama reply, saved history, and deletion")


if __name__ == "__main__":
    run()
