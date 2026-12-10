"""HTTP side of the voice agent service.

DNMS ──POST /calls──▶ checks ──▶ Plivo dials the number
Plivo ──POST /plivo/answer/<ref>──▶ answer XML: stream the audio to /plivo/ws/<ref>
Plivo ══WS /plivo/ws/<ref>══▶ the voice pipeline (pipeline.py) talks to them
Plivo ──POST /plivo/hangup/<ref>──▶ the call is over
then: the result ──POST resultUrl──▶ DNMS (POST /api/voice-agent/hook/<callId>)

DNMS decides who may be called (test numbers, armed real calls, calling hours, do-not-call) and
writes the agent's instructions. This service only refuses what it can't do: no key, not set up,
or too many calls at once.
"""

import asyncio
import secrets
import time
from typing import Any, Literal
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Header, HTTPException, Request, WebSocket
from fastapi.responses import Response
from loguru import logger
from pipecat.runner.utils import parse_telephony_websocket
from pipecat.serializers.plivo import PlivoFrameSerializer
from pipecat.transports.websocket.fastapi import FastAPIWebsocketParams, FastAPIWebsocketTransport
from pydantic import BaseModel, Field

from pipeline import run_bot
from plivo_api import (
    HANGUP_XML,
    PlivoError,
    place_call,
    signature_ok,
    stream_xml,
    unreached_outcome,
)
from session import CallLog, CallRequest, CallSession, SessionRegistry
from settings import Settings, load_settings
from tools import CallResources

RESULT_POST_ATTEMPTS = 4
KEY_CHECK_TTL_SECS = 300
LINK_CHECK_TTL_SECS = 60
ELEVENLABS_VOICES_URL = "https://api.elevenlabs.io/v2/voices"
CARTESIA_VOICES_URL = "https://api.cartesia.ai/voices"
CARTESIA_VERSION = "2026-08-14"
PING_NAME = "dnms-voice-agent"
# Voice providers that need their own key, with the env var that holds it.
KEYED_PROVIDERS = {"elevenlabs": "ELEVENLABS_API_KEY", "cartesia": "CARTESIA_API_KEY"}
PROVIDER_NAMES = {"elevenlabs": "ElevenLabs", "cartesia": "Cartesia"}


def cartesia_headers(key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {key}", "Cartesia-Version": CARTESIA_VERSION}


class StartCall(BaseModel):
    """POST /calls, as DNMS sends it (features/voice-agent/server/agent-client.ts)."""

    to: str = Field(pattern=r"^\+[1-9]\d{7,14}$")
    name: str = Field(min_length=1, max_length=80)
    mode: Literal["test", "real"] = "test"
    language: str = Field(default="en-IN", max_length=10)
    ttsProvider: Literal["sarvam", "elevenlabs", "cartesia"] = "sarvam"
    voice: str = Field(default="priya", min_length=1, max_length=60)
    """A Sarvam voice name, or an ElevenLabs or Cartesia voice id."""
    instruction: str = Field(min_length=50, max_length=40_000)
    outcomes: list[str] = Field(min_length=1, max_length=20)
    takeMessages: bool = False
    ringTimeoutSecs: int = Field(default=30, ge=10, le=60)
    timeLimitSecs: int = Field(default=480, ge=60, le=1200)
    resultUrl: str | None = Field(default=None, max_length=2000)
    resultToken: str | None = Field(default=None, max_length=200)


class CallService:
    """Everything a call needs, created once per process (tests build their own)."""

    def __init__(
        self,
        settings: Settings,
        http: httpx.AsyncClient | None = None,
        log: CallLog | None = None,
    ):
        self.settings = settings
        self.registry = SessionRegistry()
        self.http = http or httpx.AsyncClient(timeout=10.0)
        self.log = log or CallLog(settings.data_dir)
        self._key_check: tuple[float, list[str]] | None = None
        self._link_check: tuple[float, bool] | None = None
        self._provider_checks: dict[str, tuple[float, str]] = {}

    def public_url(self, path: str) -> str:
        return f"{self.settings.public_base_url}{path}"

    def stream_url(self, ref: str) -> str:
        parts = urlsplit(self.public_url(f"/plivo/ws/{ref}"))
        scheme = "wss" if parts.scheme == "https" else "ws"
        return parts._replace(scheme=scheme).geturl()

    def result_url_allowed(self, url: str | None) -> bool:
        prefixes = self.settings.result_url_prefixes
        return not url or not prefixes or any(url.startswith(p) for p in prefixes)

    async def key_problems(self) -> list[str]:
        """Keys a call can't work without, checked against their APIs (cached for 5 minutes).

        A rejected Anthropic key leaves the agent silent on a connected call, so it is caught here,
        before anyone is dialled. A network failure isn't counted as a problem."""
        now = time.time()
        if self._key_check and now - self._key_check[0] < KEY_CHECK_TTL_SECS:
            return self._key_check[1]
        problems: list[str] = []
        key = self.settings.anthropic_api_key
        if key:
            try:
                res = await self.http.get(
                    "https://api.anthropic.com/v1/models",
                    headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                )
                if res.status_code in (401, 403):
                    problems.append(
                        "ANTHROPIC_API_KEY was rejected by Anthropic (invalid or revoked)"
                    )
            except httpx.HTTPError as e:
                logger.warning(f"Couldn't check the Anthropic key: {e}")
        self._key_check = (now, problems)
        return problems

    async def public_link_ok(self) -> bool | None:
        """Whether Plivo can reach this service at PUBLIC_BASE_URL (the ngrok tunnel locally).
        Asks our own /ping through it; cached for a minute. None = no public URL set."""
        base = self.settings.public_base_url
        if not base:
            return None
        now = time.time()
        if self._link_check and now - self._link_check[0] < LINK_CHECK_TTL_SECS:
            return self._link_check[1]
        try:
            res = await self.http.get(
                f"{base}/ping", headers={"ngrok-skip-browser-warning": "1"}, timeout=8.0
            )
            ok = res.status_code == 200 and res.json().get("service") == PING_NAME
        except (httpx.HTTPError, ValueError):
            ok = False
        self._link_check = (now, ok)
        return ok

    def provider_key(self, provider: str) -> str | None:
        if provider == "elevenlabs":
            return self.settings.elevenlabs_api_key
        if provider == "cartesia":
            return self.settings.cartesia_api_key
        return None

    async def provider_state(self, provider: str) -> str:
        """'ok', 'missing' (no key) or 'invalid' (the provider rejects it), for ElevenLabs or
        Cartesia. Cached for 5 minutes. Only calls that use that provider's voice depend on it."""
        key = self.provider_key(provider)
        if not key:
            return "missing"
        now = time.time()
        cached = self._provider_checks.get(provider)
        if cached and now - cached[0] < KEY_CHECK_TTL_SECS:
            return cached[1]
        state = "ok"
        try:
            if provider == "cartesia":
                res = await self.http.get(
                    CARTESIA_VOICES_URL, headers=cartesia_headers(key), params={"limit": 1}
                )
            else:
                res = await self.http.get(
                    ELEVENLABS_VOICES_URL, headers={"xi-api-key": key}, params={"page_size": 1}
                )
            if res.status_code in (401, 403):
                state = "invalid"
        except httpx.HTTPError as e:
            logger.warning(f"Couldn't check the {PROVIDER_NAMES[provider]} key: {e}")
        self._provider_checks[provider] = (now, state)
        return state

    async def cartesia_voices(self, key: str) -> dict[str, Any]:
        """Cartesia's Hindi voices, then any of the account's own, for the voice pickers."""
        provider = "cartesia"
        found: dict[str, dict[str, Any]] = {}
        for params in (
            {"language": "hi", "limit": 100, "expand[]": "preview_file_url"},
            {"is_owner": "true", "limit": 100, "expand[]": "preview_file_url"},
        ):
            try:
                res = await self.http.get(
                    CARTESIA_VOICES_URL, headers=cartesia_headers(key), params=params
                )
            except httpx.HTTPError as e:
                return {"provider": provider, "voices": [], "error": f"Cartesia unreachable: {e}"}
            if res.status_code >= 400:
                return {
                    "provider": provider,
                    "voices": [],
                    "error": f"Cartesia answered {res.status_code}",
                }
            payload = res.json()
            for v in payload.get("data", []) if isinstance(payload, dict) else payload:
                if not v.get("id") or v.get("status") == "archived":
                    continue
                accents = [a.get("locale") for a in v.get("accents") or [] if a.get("locale")]
                found[v["id"]] = {
                    "id": v["id"],
                    "name": v.get("name"),
                    "category": "own" if v.get("is_owner") else "premade",
                    "gender": {"feminine": "female", "masculine": "male"}.get(
                        v.get("gender") or "", v.get("gender")
                    ),
                    "accent": "Hindi" if v.get("language") == "hi" or "hi-IN" in accents else None,
                    "age": None,
                    "description": v.get("tagline") or v.get("description"),
                    "previewUrl": v.get("preview_file_url"),
                }
        return {"provider": provider, "voices": list(found.values())}

    async def voices(self, provider: str) -> dict[str, Any]:
        """The voices this account can speak with, for DNMS's voice pickers."""
        if provider not in KEYED_PROVIDERS:
            return {"provider": provider, "voices": []}
        key = self.provider_key(provider)
        if not key:
            return {
                "provider": provider,
                "voices": [],
                "error": f"{KEYED_PROVIDERS[provider]} isn't set",
            }
        if provider == "cartesia":
            return await self.cartesia_voices(key)
        try:
            res = await self.http.get(
                ELEVENLABS_VOICES_URL, headers={"xi-api-key": key}, params={"page_size": 100}
            )
        except httpx.HTTPError as e:
            return {"provider": provider, "voices": [], "error": f"ElevenLabs unreachable: {e}"}
        if res.status_code >= 400:
            return {
                "provider": provider,
                "voices": [],
                "error": f"ElevenLabs answered {res.status_code}",
            }
        voices = []
        for v in res.json().get("voices", []):
            labels = v.get("labels") or {}
            voices.append(
                {
                    "id": v.get("voice_id"),
                    "name": v.get("name"),
                    "category": v.get("category"),
                    "gender": labels.get("gender"),
                    "accent": labels.get("accent"),
                    "age": labels.get("age"),
                    "description": labels.get("description") or labels.get("descriptive"),
                    "previewUrl": v.get("preview_url"),
                }
            )
        return {"provider": provider, "voices": [v for v in voices if v["id"]]}

    async def problems(self) -> list[str]:
        """Everything that would make a call fail or go silent, for /health and before dialling."""
        problems = list(await self.key_problems())
        if self.settings.plivo_ready and await self.public_link_ok() is False:
            problems.append(
                "PUBLIC_BASE_URL can't be reached, so Plivo can't connect calls "
                "(locally: is ngrok running, and is its URL in voice-agent/.env?)"
            )
        return problems

    async def start(self, body: StartCall) -> dict[str, Any]:
        if not (self.settings.plivo_ready or self.settings.dry_run):
            missing = ", ".join(self.settings.missing_for_calls())
            return {"status": "failed", "reason": "not_ready", "error": f"Missing: {missing}"}
        problems = await self.problems()
        if problems and not (self.settings.dry_run and not self.settings.plivo_ready):
            return {"status": "failed", "reason": "service_problem", "error": "; ".join(problems)}
        if not self.result_url_allowed(body.resultUrl):
            return {"status": "failed", "reason": "result_url_not_allowed"}
        if len(self.registry.active()) >= self.settings.max_active_calls:
            return {"status": "skipped", "reason": "too_many_calls"}
        if body.ttsProvider in KEYED_PROVIDERS:
            state = await self.provider_state(body.ttsProvider)
            env, name = KEYED_PROVIDERS[body.ttsProvider], PROVIDER_NAMES[body.ttsProvider]
            if state != "ok":
                return {
                    "status": "failed",
                    "reason": "voice_provider_not_ready",
                    "error": f"{env} isn't set on the voice agent"
                    if state == "missing"
                    else f"{name} rejected {env} (invalid or revoked)",
                }

        request = CallRequest(
            to=body.to,
            name=body.name.strip(),
            mode=body.mode,
            language=body.language,
            tts_provider=body.ttsProvider,
            voice=body.voice,
            instruction=body.instruction,
            outcomes=tuple(dict.fromkeys(o.strip() for o in body.outcomes if o.strip())),
            take_messages=body.takeMessages,
            ring_timeout_secs=body.ringTimeoutSecs,
            time_limit_secs=body.timeLimitSecs,
            result_url=body.resultUrl,
            result_token=body.resultToken,
        )
        session = CallSession(request=request)
        self.registry.add(session)

        if self.settings.dry_run and not self.settings.plivo_ready:
            asyncio.create_task(self._simulate(session))
            return {"status": "dialing", "dryRun": True, "ref": session.ref}

        try:
            session.request_uuid = await place_call(
                self.settings,
                request.to,
                answer_url=self.public_url(f"/plivo/answer/{session.ref}"),
                hangup_url=self.public_url(f"/plivo/hangup/{session.ref}"),
                ring_timeout_secs=request.ring_timeout_secs,
                time_limit_secs=request.time_limit_secs,
                client=self.http,
            )
        except PlivoError as e:
            logger.error(f"Plivo refused the call to {request.name}: {e}")
            session.error = f"Plivo refused the call: {e}"
            await self.finalize(session, "failed")
            return {"status": "failed", "error": str(e)}
        logger.info(
            f"Dialling {request.name} ({request.mode}, Plivo request {session.request_uuid})"
        )
        return {"status": "dialing", "ref": session.ref, "requestUuid": session.request_uuid}

    async def _simulate(self, session: CallSession) -> None:
        """DRY_RUN without Plivo: a pretend call, so DNMS -> service -> DNMS can be tested."""
        await asyncio.sleep(2)
        session.answered = session.connected = True
        session.connected_at = time.time()
        await self.post_result(session, {"status": "in_progress"})
        await asyncio.sleep(3)
        req = session.request
        session.outcome = req.outcomes[0]
        session.summary = f"Dry run (no real call): pretended the outcome was {session.outcome}."
        session.transcript = [
            ("Agent", f"Hello {req.name}, this is a dry run. No real call was made."),
            (req.name, "Okay."),
            ("tool: end_call", f'{{"outcome": "{session.outcome}"}}'),
        ]
        if req.take_messages:
            session.message = "Dry run: no real message."
        await self.finalize(session, "completed")

    async def post_result(self, session: CallSession, payload: dict[str, Any]) -> bool:
        """POSTs to DNMS's resultUrl with the service key and the call's token. Retries a few times."""
        req = session.request
        if not req.result_url or session.demo:
            return False
        body = {"token": req.result_token, "ref": session.ref, **payload}
        headers = {"Authorization": f"Bearer {self.settings.api_key or ''}"}
        for attempt in range(1, RESULT_POST_ATTEMPTS + 1):
            try:
                res = await self.http.post(req.result_url, json=body, headers=headers)
                if res.status_code < 500:
                    if res.status_code >= 400:
                        logger.error(
                            f"DNMS refused the result ({res.status_code}): {res.text[:200]}"
                        )
                    return res.status_code < 400
            except httpx.HTTPError as e:
                logger.warning(f"Posting the result to DNMS failed (try {attempt}): {e}")
            await asyncio.sleep(min(2**attempt, 10))
        logger.error(f"Gave up posting the result of call {session.ref} to DNMS")
        return False

    async def finalize(self, session: CallSession, status: str | None = None) -> None:
        """Reports the call once: the local log, then DNMS."""
        if session.finalized:
            return
        session.finalized = True
        session.ended_at = session.ended_at or time.time()
        status = status or ("completed" if session.connected else "failed")
        req = session.request
        result = {
            "status": status,
            "outcome": session.outcome,
            "summary": session.summary,
            "message": session.message,
            "transcript": session.transcript_text() or None,
            "durationSec": session.duration_secs,
            "error": session.error,
        }
        logger.info(f"Call {session.ref} to {req.name}: {status} / {session.outcome}")
        if not session.demo:
            try:
                self.log.write(
                    {"ref": session.ref, "to": req.to, "name": req.name, "mode": req.mode, **result}
                )
            except OSError as e:
                logger.error(f"Could not write the call log: {e}")
        await self.post_result(session, result)

    # ── Plivo callbacks ────────────────────────────────────────────────

    async def verified_form(self, request: Request) -> dict[str, str]:
        form = {k: str(v) for k, v in (await request.form()).items()}
        url = self.public_url(request.url.path)
        if not signature_ok(self.settings, url, form, request.headers):
            logger.warning(
                f"Rejected a callback to {request.url.path}: bad Plivo signature. Check that "
                "PUBLIC_BASE_URL is exactly the URL Plivo calls and PLIVO_AUTH_TOKEN is right."
            )
            raise HTTPException(403, "invalid signature")
        return form

    async def answer(self, ref: str, request: Request) -> Response:
        form = await self.verified_form(request)
        session = self.registry.get(ref)
        if not session or session.finalized:
            return Response(HANGUP_XML, media_type="application/xml")
        session.answered = True
        session.call_uuid = form.get("CallUUID") or session.call_uuid
        return Response(stream_xml(self.stream_url(ref)), media_type="application/xml")

    async def hangup(self, ref: str, request: Request) -> Response:
        form = await self.verified_form(request)
        session = self.registry.get(ref)
        if session:
            session.hangup = form
            # A connected call is reported when its pipeline ends (see stream()).
            if not session.connected:
                await self.finalize(session, unreached_outcome(form, session.answered))
        return Response("ok", media_type="text/plain")

    async def stream(self, ref: str, websocket: WebSocket) -> None:
        session = self.registry.get(ref)
        if not session or session.connected or session.finalized:
            await websocket.close(code=4003)
            return
        await websocket.accept()
        transport_type, call_data = await parse_telephony_websocket(websocket)
        if transport_type != "plivo":
            logger.warning(f"Unexpected stream on /plivo/ws: {transport_type}")
            await websocket.close(code=4003)
            return

        session.connected = True
        session.connected_at = time.time()
        asyncio.create_task(self.post_result(session, {"status": "in_progress"}))
        serializer = PlivoFrameSerializer(
            stream_id=call_data["stream_id"],
            call_id=call_data["call_id"],
            auth_id=self.settings.plivo_auth_id,
            auth_token=self.settings.plivo_auth_token,
        )
        transport = FastAPIWebsocketTransport(
            websocket=websocket,
            params=FastAPIWebsocketParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
                add_wav_header=False,
                serializer=serializer,
            ),
        )
        try:
            await run_bot(
                transport, CallResources(session=session), self.settings, sample_rate=8000
            )
        except Exception as e:
            logger.exception(f"Call {ref} crashed")
            session.error = f"The voice pipeline crashed: {type(e).__name__}"
        finally:
            session.ended_at = time.time()
            await self.finalize(session, "completed")


_service: CallService | None = None


def service() -> CallService:
    global _service
    if _service is None:
        _service = CallService(load_settings())
    return _service


router = APIRouter()


@router.get("/ping")
async def ping() -> dict[str, Any]:
    """Answered through the public URL to prove Plivo can reach this service (see public_link_ok)."""
    return {"ok": True, "service": PING_NAME}


@router.get("/health")
async def health() -> dict[str, Any]:
    s = service().settings
    return {
        "ok": True,
        "plivo": s.plivo_ready,
        "dryRun": s.dry_run and not s.plivo_ready,
        "fromNumber": s.plivo_from_number,
        "publicUrl": s.public_base_url,
        "publicUrlOk": await service().public_link_ok(),
        "activeCalls": len(service().registry.active()),
        "missing": s.missing_for_calls(),
        "problems": await service().problems(),
        # Voice providers this service can speak with: ok | missing | invalid.
        "ttsProviders": {
            "sarvam": "ok" if s.sarvam_api_key else "missing",
            "elevenlabs": await service().provider_state("elevenlabs"),
            "cartesia": await service().provider_state("cartesia"),
        },
    }


def require_key(authorization: str) -> None:
    """DNMS's shared key (VOICE_AGENT_API_KEY) as a Bearer token."""
    expected = service().settings.api_key
    if not expected:
        raise HTTPException(503, "VOICE_AGENT_API_KEY is not set.")
    token = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(401, "unauthorized")


@router.post("/calls")
async def start_call(body: StartCall, authorization: str = Header(default="")) -> dict[str, Any]:
    """Called by DNMS. Answers at once; the result is posted to resultUrl when the call ends."""
    require_key(authorization)
    return await service().start(body)


@router.get("/voices")
async def list_voices(
    provider: Literal["sarvam", "elevenlabs", "cartesia"] = "elevenlabs",
    authorization: str = Header(default=""),
) -> dict[str, Any]:
    """The voices DNMS can offer for a provider (ElevenLabs: the ones this account can use;
    Cartesia: its Hindi voices and the account's own)."""
    require_key(authorization)
    return await service().voices(provider)


@router.post("/plivo/answer/{ref}")
async def plivo_answer(ref: str, request: Request) -> Response:
    return await service().answer(ref, request)


@router.post("/plivo/hangup/{ref}")
async def plivo_hangup(ref: str, request: Request) -> Response:
    return await service().hangup(ref, request)


@router.websocket("/plivo/ws/{ref}")
async def plivo_stream(ref: str, websocket: WebSocket) -> None:
    await service().stream(ref, websocket)
