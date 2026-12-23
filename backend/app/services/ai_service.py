import httpx

from backend.app.core.config import OLLAMA_MODEL, OLLAMA_TIMEOUT_SECONDS, OLLAMA_URL


async def generate_ai_response(messages: list[dict]) -> str:
    async with httpx.AsyncClient(timeout=OLLAMA_TIMEOUT_SECONDS) as client:
        response = await client.post(
            OLLAMA_URL,
            json={"model": OLLAMA_MODEL, "messages": messages, "stream": False},
        )
        response.raise_for_status()

    content = response.json().get("message", {}).get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Ollama returned an invalid chat response")

    return content.strip()


async def is_ai_available() -> bool:
    """Cheap check that Ollama is reachable and the configured model is installed."""
    tags_url = OLLAMA_URL.rsplit("/api/", 1)[0] + "/api/tags"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.get(tags_url)
            response.raise_for_status()
        models = {model.get("name") for model in response.json().get("models", [])}
        return OLLAMA_MODEL in models or f"{OLLAMA_MODEL}:latest" in models
    except (httpx.HTTPError, ValueError, AttributeError):
        return False
