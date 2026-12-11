import asyncio
import json
import os
import shutil
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ValidationInfo, field_validator

from workspace import init_db, router as workspace_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(workspace_router)

BASE = Path(__file__).parent
SYSTEM_PROMPT = (BASE / "system_prompt.txt").read_text()
AGENT_MODELS = json.loads((BASE / "agent_models.json").read_text())
CLAUDE_BIN = shutil.which("claude") or "claude"
CODEX_BIN = shutil.which("codex") or "codex"
Agent = Literal["claude", "codex"]
Effort = Literal["low", "medium", "high", "xhigh", "max"]
Speed = Literal["standard", "fast"]
FORWARD_URL = os.getenv("FORWARD_URL")  # optional: where to send results


@app.get("/")
async def root():
    return {"message": "Hello World"}


class Job(BaseModel):
    prompt: str
    agent: Agent = "claude"
    model: str | None = None
    effort: Effort | None = None
    speed: Speed = "standard"

    @field_validator("model")
    @classmethod
    def validate_model(cls, model: str | None, info: ValidationInfo) -> str | None:
        agent = info.data.get("agent")
        if model is not None and agent is not None and model not in AGENT_MODELS[agent]:
            raise ValueError(f"Unsupported model for {agent}")
        return model


def claude_option_args(model: str | None, effort: Effort | None, speed: Speed) -> list[str]:
    args: list[str] = []
    if model is not None:
        args.extend(["--model", model])
    if effort is not None:
        args.extend(["--effort", effort])
    args.extend(["--settings", json.dumps({"fastMode": speed == "fast"})])
    return args


def codex_option_args(model: str | None, effort: Effort | None, speed: Speed) -> list[str]:
    args: list[str] = []
    if model is not None:
        args.extend(["--model", model])
    if effort is not None:
        args.extend(["-c", f"model_reasoning_effort={json.dumps(effort)}"])
    if speed == "fast":
        args.extend(["-c", 'service_tier="fast"'])
    return args


CLAUDE_ARGS = [
    CLAUDE_BIN, "-p",
    "--append-system-prompt", SYSTEM_PROMPT,
    "--allowedTools", "Read,Grep,WebSearch",  # no Bash/Write: prompt is user input
    "--max-turns", "10",
]


async def run_claude(
    prompt: str,
    model: str | None = None,
    effort: Effort | None = None,
    speed: Speed = "standard",
) -> str:
    """Run the local Claude Code CLI headlessly and return its final answer."""
    proc = await asyncio.create_subprocess_exec(
        *CLAUDE_ARGS, *claude_option_args(model, effort, speed), "--output-format", "json",
        cwd=BASE,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(prompt.encode()), timeout=300)
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(504, "claude timed out")

    if proc.returncode != 0:
        raise HTTPException(502, err.decode() or out.decode() or "claude failed")

    data = json.loads(out)
    if data.get("is_error"):
        raise HTTPException(502, data.get("result") or "claude error")
    return data["result"]


async def forward(result: str) -> None:
    if FORWARD_URL:
        async with httpx.AsyncClient(timeout=30) as client:
            r = await client.post(FORWARD_URL, json={"result": result})
            r.raise_for_status()


async def run_codex(
    prompt: str,
    model: str | None = None,
    effort: Effort | None = None,
    speed: Speed = "standard",
) -> str:
    """Return the Codex CLI's final message in the app's reply format."""
    with TemporaryDirectory(prefix="learn-anything-codex-") as directory:
        answer = Path(directory) / "answer.txt"
        try:
            proc = await asyncio.create_subprocess_exec(
                CODEX_BIN, "--ask-for-approval", "never", "exec",
                "--sandbox", "read-only", "--skip-git-repo-check", "--ephemeral",
                "--ignore-user-config",
                "-c", f"developer_instructions={json.dumps(SYSTEM_PROMPT, ensure_ascii=False)}",
                *codex_option_args(model, effort, speed),
                "--output-last-message", str(answer), "-",
                cwd=directory,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
        except FileNotFoundError:
            raise HTTPException(503, "Codex CLI is not installed on the server.") from None

        try:
            await asyncio.wait_for(proc.communicate(prompt.encode()), timeout=300)
        except TimeoutError:
            raise HTTPException(504, "Codex timed out.") from None
        finally:
            if proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
                await proc.wait()

        if proc.returncode != 0:
            raise HTTPException(502, "Codex failed. Check the server's Codex login and try again.")
        result = answer.read_text(encoding="utf-8") if answer.is_file() else ""
        if not result.strip():
            raise HTTPException(502, "Codex returned an empty answer. Try again.")
        return result


async def stream_codex(
    prompt: str,
    model: str | None = None,
    effort: Effort | None = None,
    speed: Speed = "standard",
):
    result = await run_codex(prompt, model, effort, speed)
    await forward(result)
    yield result


async def stream_claude(
    prompt: str,
    model: str | None = None,
    effort: Effort | None = None,
    speed: Speed = "standard",
):
    """Yield text chunks from the local Claude Code CLI as they are generated."""
    proc = await asyncio.create_subprocess_exec(
        *CLAUDE_ARGS,
        *claude_option_args(model, effort, speed),
        "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        cwd=BASE,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        limit=10 * 1024 * 1024,  # one JSON event per line; tool results can be big
    )
    proc.stdin.write(prompt.encode())
    proc.stdin.close()

    result = None
    try:
        async for line in proc.stdout:
            event = json.loads(line)
            if event["type"] == "stream_event":
                e = event["event"]
                if e["type"] == "content_block_delta" and e["delta"]["type"] == "text_delta":
                    yield e["delta"]["text"]
            elif event["type"] == "result":
                result = event
        await proc.wait()
    finally:
        if proc.returncode is None:  # client disconnected mid-stream
            proc.kill()

    # Before the first chunk this becomes a proper error response (see process_stream);
    # after it, raising breaks off the stream and the frontend reports the interruption.
    if result is None or result.get("is_error"):
        raise HTTPException(502, (result or {}).get("result") or "Claude Code failed. Try again.")
    await forward(result["result"])


@app.post("/process")
async def process(job: Job):
    run = run_codex if job.agent == "codex" else run_claude
    result = await run(job.prompt, job.model, job.effort, job.speed)
    await forward(result)
    return {"result": result}


@app.post("/process/stream")
async def process_stream(job: Job):
    stream = stream_codex if job.agent == "codex" else stream_claude
    chunks = stream(job.prompt, job.model, job.effort, job.speed)
    # Wait for the first chunk so a failure before any text still gets an error status.
    try:
        first = await anext(chunks)
    except StopAsyncIteration:
        raise HTTPException(502, "Claude Code returned an empty answer. Try again.")

    async def body():
        try:
            yield first
            async for chunk in chunks:
                yield chunk
        finally:
            await chunks.aclose()

    return StreamingResponse(body(), media_type="text/plain; charset=utf-8")
