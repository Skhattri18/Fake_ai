import httpx


OLLAMA_URL = "http://localhost:11434/api/chat"
MODEL_NAME = "qwen2.5:3b"


async def generate_ai_response(messages: list[dict]) -> str:

    async with httpx.AsyncClient(timeout=120.0) as client:

        response = await client.post(
            OLLAMA_URL,
            json={
                "model": MODEL_NAME,
                "messages": messages,
                "stream": False
            }
        )

        response.raise_for_status()

        result = response.json()
        content = result.get("message", {}).get("content")

        if not isinstance(content, str) or not content.strip():
            raise ValueError("Ollama returned an invalid chat response")

        return content
