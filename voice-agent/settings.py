"""Configuration, read from the environment (see .env.example)."""

import os
from dataclasses import dataclass
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent


def _get(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name, "").strip()
    return value or default


def _flag(name: str, default: bool = False) -> bool:
    value = _get(name)
    return default if value is None else value.lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(_get(name) or default)
    except ValueError:
        return default


def _float(name: str, default: float, low: float, high: float) -> float:
    try:
        value = float(_get(name) or default)
    except ValueError:
        return default
    return min(high, max(low, value))


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: str | None
    anthropic_model: str
    sarvam_api_key: str | None
    sarvam_stt_mode: str
    elevenlabs_api_key: str | None
    """Optional second voice provider (DNMS picks it per project or script)."""
    elevenlabs_model: str
    """eleven_v4_turbo by default: the most human model that is still fast enough for a call.
    eleven_v3*/eleven_v4* models use the Text-to-Dialogue endpoint; Flash/Turbo v2.5 the TTS one."""
    elevenlabs_stability: float
    """0.0 = most expressive (can drift), 0.5 = natural, closest to the voice, 1.0 = flat."""
    elevenlabs_expressive: bool
    """On v3/v4 models, let the agent colour its voice (warm, excited, a chuckle) by tags."""

    plivo_auth_id: str | None
    plivo_auth_token: str | None
    plivo_from_number: str | None
    """The Plivo number people see as the caller, E.164 (e.g. +918065534126)."""
    public_base_url: str | None
    """Where Plivo reaches this service: the ngrok URL locally, https://<domain>/voice-agent on the
    VPS. No trailing slash."""

    api_key: str | None
    """Shared with DNMS (VOICE_AGENT_API_KEY): DNMS sends it to /calls, this service sends it back
    with every result."""
    result_url_prefixes: tuple[str, ...]
    """Results are only posted to URLs starting with one of these. Empty = any (local testing)."""

    max_active_calls: int
    dry_run: bool
    """No Plivo: each call is pretended, so DNMS -> service -> DNMS can be tested for free."""
    demo_instruction_file: Path | None
    demo_language: str
    demo_voice: str
    demo_tts_provider: str
    data_dir: Path
    sarvam_pace: float = 1.3
    """How fast the Sarvam voice speaks: 1.0 = bulbul's own pace (a little slow on calls), 0.5-2.0."""
    sarvam_temperature: float = 0.8
    """How lively the Sarvam voice is, 0.01-1.0. bulbul's own 0.6 sounded flat on calls."""
    cartesia_api_key: str | None = None
    """Optional third voice provider, being tried out (DNMS picks it per project or script)."""
    cartesia_model: str = "sonic-3.6"
    """Cartesia's voice model. It streams a reply in pieces but keeps the tone across them."""

    @property
    def plivo_ready(self) -> bool:
        return bool(
            self.plivo_auth_id
            and self.plivo_auth_token
            and self.plivo_from_number
            and self.public_base_url
        )

    def missing_for_calls(self) -> list[str]:
        required = {
            "ANTHROPIC_API_KEY": self.anthropic_api_key,
            "SARVAM_API_KEY": self.sarvam_api_key,
            "PLIVO_AUTH_ID": self.plivo_auth_id,
            "PLIVO_AUTH_TOKEN": self.plivo_auth_token,
            "PLIVO_FROM_NUMBER": self.plivo_from_number,
            "PUBLIC_BASE_URL": self.public_base_url,
            "VOICE_AGENT_API_KEY": self.api_key,
        }
        return [name for name, value in required.items() if not value]


def load_settings() -> Settings:
    demo = _get("DEMO_INSTRUCTION_FILE")
    return Settings(
        anthropic_api_key=_get("ANTHROPIC_API_KEY"),
        anthropic_model=_get("ANTHROPIC_MODEL", "claude-haiku-5-5") or "claude-haiku-5-5",
        sarvam_api_key=_get("SARVAM_API_KEY"),
        sarvam_stt_mode=_get("SARVAM_STT_MODE", "transcribe") or "transcribe",
        elevenlabs_api_key=_get("ELEVENLABS_API_KEY"),
        elevenlabs_model=_get("ELEVENLABS_MODEL", "eleven_v4_turbo") or "eleven_v4_turbo",
        elevenlabs_stability=_float("ELEVENLABS_STABILITY", 0.5, 0.0, 1.0),
        elevenlabs_expressive=_flag("ELEVENLABS_EXPRESSIVE", True),
        plivo_auth_id=_get("PLIVO_AUTH_ID"),
        plivo_auth_token=_get("PLIVO_AUTH_TOKEN"),
        plivo_from_number=_get("PLIVO_FROM_NUMBER"),
        public_base_url=(_get("PUBLIC_BASE_URL") or "").rstrip("/") or None,
        api_key=_get("VOICE_AGENT_API_KEY"),
        result_url_prefixes=tuple(
            p.strip() for p in (_get("RESULT_URL_PREFIXES") or "").split(",") if p.strip()
        ),
        max_active_calls=max(1, _int("MAX_ACTIVE_CALLS", 3)),
        dry_run=_flag("DRY_RUN"),
        demo_instruction_file=(AGENT_DIR / demo) if demo else None,
        demo_language=_get("DEMO_LANGUAGE", "en-IN") or "en-IN",
        demo_voice=_get("DEMO_VOICE", "priya") or "priya",
        demo_tts_provider=_get("DEMO_TTS_PROVIDER", "sarvam") or "sarvam",
        data_dir=Path(_get("DATA_DIR") or AGENT_DIR / "data"),
        sarvam_pace=_float("SARVAM_PACE", 1.3, 0.5, 2.0),
        sarvam_temperature=_float("SARVAM_TEMPERATURE", 0.8, 0.01, 1.0),
        cartesia_api_key=_get("CARTESIA_API_KEY"),
        cartesia_model=_get("CARTESIA_MODEL", "sonic-3.6") or "sonic-3.6",
    )
