import os
from collections.abc import AsyncIterator
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

import main

HELLO = {"messages": [{"role": "user", "content": "Hi"}]}
UPSTREAM = httpx2.Request("POST", "https://claude.test")

http = TestClient(main.app)


class FakeStream:
    def __init__(self, *parts: str | Exception, stop_reason: str | None = "end_turn") -> None:
        self.parts = parts
        self.stop_reason = stop_reason
        self.closed = False

    async def __aenter__(self) -> "FakeStream":
        return self

    async def __aexit__(self, *_: object) -> None:
        self.closed = True

    @property
    async def text_stream(self) -> AsyncIterator[str]:
        for part in self.parts:
            if isinstance(part, Exception):
                raise part
            yield part

    async def get_final_message(self) -> SimpleNamespace:
        return SimpleNamespace(stop_reason=self.stop_reason)


def use(monkeypatch: pytest.MonkeyPatch, stream: FakeStream) -> FakeStream:
    messages = SimpleNamespace(stream=lambda **_: stream)
    client = SimpleNamespace(beta=SimpleNamespace(messages=messages))
    monkeypatch.setattr(main, "get_client", lambda: client)
    return stream


def status_error(kind: type[anthropic.APIStatusError], status: int) -> anthropic.APIStatusError:
    return kind("secret", response=httpx2.Response(status, request=UPSTREAM), body=None)


def test_streams_text_without_leading_blanks(monkeypatch: pytest.MonkeyPatch) -> None:
    stream = use(monkeypatch, FakeStream("\n", " root", " = Card()"))
    response = http.post("/api/chat", json=HELLO)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/plain; charset=utf-8"
    assert response.text == "root = Card()"
    assert stream.closed


@pytest.mark.parametrize(
    ("stream", "status", "detail"),
    [
        (FakeStream(status_error(anthropic.AuthenticationError, 401)), 500, "No valid Claude"),
        (FakeStream(status_error(anthropic.RateLimitError, 429)), 429, "too many requests"),
        (FakeStream(anthropic.APIConnectionError(request=UPSTREAM)), 502, "Could not reach"),
        (FakeStream(status_error(anthropic.BadRequestError, 400)), 502, "could not answer"),
        (FakeStream(stop_reason="refusal"), 422, "declined"),
        (FakeStream(stop_reason="max_tokens"), 502, "length limit"),
        (FakeStream(" \n"), 502, "empty answer"),
    ],
)
def test_failure_before_text_sets_the_status(
    monkeypatch: pytest.MonkeyPatch, stream: FakeStream, status: int, detail: str
) -> None:
    use(monkeypatch, stream)
    response = http.post("/api/chat", json=HELLO)
    assert response.status_code == status
    assert detail in response.json()["detail"]
    assert "secret" not in response.text
    assert stream.closed


@pytest.mark.parametrize(
    "stream",
    [
        FakeStream("Half", anthropic.APIConnectionError(request=UPSTREAM)),
        FakeStream("Half", stop_reason="refusal"),
        FakeStream("Half", stop_reason="max_tokens"),
        FakeStream("Half", stop_reason="model_context_window_exceeded"),
        FakeStream("Half", stop_reason=None),
    ],
)
def test_failure_after_text_breaks_the_stream(
    monkeypatch: pytest.MonkeyPatch, stream: FakeStream
) -> None:
    use(monkeypatch, stream)
    with pytest.raises((anthropic.APIConnectionError, RuntimeError)):
        http.post("/api/chat", json=HELLO)
    assert stream.closed


@pytest.mark.parametrize(
    "messages",
    [
        [],
        [{"role": "user", "content": " \n"}],
        [{"role": "system", "content": "Hi"}],
        [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}],
    ],
)
def test_refuses_invalid_messages(messages: list[dict[str, Any]]) -> None:
    assert http.post("/api/chat", json={"messages": messages}).status_code == 422


@pytest.mark.parametrize(
    "content_type",
    ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data", None],
)
def test_refuses_json_sent_as_another_type(content_type: str | None) -> None:
    headers = {"content-type": content_type} if content_type else {}
    body = b'{"messages": [{"role": "user", "content": "Hi"}]}'
    assert http.post("/api/chat", content=body, headers=headers).status_code == 422


def test_refuses_a_conversation_that_is_too_long() -> None:
    messages = [{"role": "user", "content": "x" * (main.MAX_CHARS + 1)}]
    response = http.post("/api/chat", json={"messages": messages})
    assert response.status_code == 413
    assert response.json()["detail"] == "This conversation is too long. Start a new chat."


def test_missing_credentials(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for name in os.environ:
        if name.startswith("ANTHROPIC_"):
            monkeypatch.delenv(name)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    monkeypatch.setenv("HOME", str(tmp_path))
    response = http.post("/api/chat", json=HELLO)
    assert response.status_code == 500
    assert response.json()["detail"] == main.CREDENTIALS_MESSAGE
