"""Per-call state shared by the HTTP routes, the Plivo callbacks and the voice pipeline."""

import json
import secrets
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class CallRequest:
    """One call, as DNMS asked for it. DNMS has already run every safety check."""

    to: str
    name: str
    mode: str
    """'test' or 'real' (for the log only: DNMS decides who may be called)."""
    language: str
    voice: str
    """A Sarvam voice name, or an ElevenLabs or Cartesia voice id, depending on tts_provider."""
    instruction: str
    """The agent's whole system instruction, built by DNMS from the project's script."""
    outcomes: tuple[str, ...]
    take_messages: bool
    ring_timeout_secs: int
    time_limit_secs: int
    result_url: str | None
    result_token: str | None
    tts_provider: str = "sarvam"
    """Who speaks the agent's words: 'sarvam', 'elevenlabs' or 'cartesia'."""


@dataclass
class CallSession:
    request: CallRequest
    demo: bool = False
    """A browser test: nothing is posted back."""
    ref: str = field(default_factory=lambda: secrets.token_urlsafe(24))
    """Unguessable id in the Plivo callback and stream URLs."""
    created_at: float = field(default_factory=time.time)

    request_uuid: str | None = None
    call_uuid: str | None = None
    answered: bool = False
    connected: bool = False
    connected_at: float | None = None
    ended_at: float | None = None
    hangup: dict[str, str] = field(default_factory=dict)

    # Set by the agent's tools during the conversation.
    outcome: str | None = None
    summary: str | None = None
    message: str | None = None
    transcript: list[tuple[str, str]] = field(default_factory=list)
    error: str | None = None

    finalized: bool = False

    @property
    def duration_secs(self) -> int:
        if not self.connected_at:
            return 0
        return int((self.ended_at or time.time()) - self.connected_at)

    def transcript_text(self) -> str:
        return "\n".join(f"[{speaker}] {text}" for speaker, text in self.transcript)


class SessionRegistry:
    """In-memory: one process serves every call. Old sessions are dropped after an hour."""

    TTL_SECS = 3600

    def __init__(self) -> None:
        self._sessions: dict[str, CallSession] = {}

    def add(self, session: CallSession) -> None:
        self._prune()
        self._sessions[session.ref] = session

    def get(self, ref: str) -> CallSession | None:
        return self._sessions.get(ref)

    def active(self) -> list[CallSession]:
        return [s for s in self._sessions.values() if not s.finalized]

    def _prune(self) -> None:
        cutoff = time.time() - self.TTL_SECS
        for ref in [r for r, s in self._sessions.items() if s.created_at < cutoff]:
            del self._sessions[ref]


class CallLog:
    """data/calls.jsonl: one line per finished call, so a result DNMS never received isn't lost."""

    def __init__(self, data_dir: Path):
        self.path = data_dir / "calls.jsonl"
        self._lock = threading.Lock()

    def write(self, record: dict[str, Any]) -> None:
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            line = {"at": datetime.now(UTC).isoformat(timespec="seconds"), **record}
            with self.path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(line, ensure_ascii=False) + "\n")
