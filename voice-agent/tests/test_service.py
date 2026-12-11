import json
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pipecat.frames.frames import EndWorkerFrame
from plivo.utils.signature_v3 import construct_post_url, get_signature_v3

import calls
from calls import CallService, StartCall
from pipeline import build_transcript
from plivo_api import place_call, signature_ok, stream_xml, unreached_outcome
from session import CallLog, CallRequest, CallSession
from settings import load_settings
from tools import CallResources, build_tools, end_call, save_message

DNMS = "https://dnms.test/api/voice-agent/hook/call-1"
OUTCOMES = ["converted", "not_interested", "callback_later", "do_not_call", "voicemail"]


def settings(tmp_path, **overrides):
    base = replace(
        load_settings(),
        anthropic_api_key="sk-test",
        sarvam_api_key="sarvam-test",
        plivo_auth_id="MAXXXXXXXXXXXXXXXXXX",
        plivo_auth_token="plivo-token",
        plivo_from_number="+918065534126",
        public_base_url="https://agent.example.ngrok.app",
        api_key="service-key",
        result_url_prefixes=(),
        max_active_calls=3,
        dry_run=False,
        data_dir=tmp_path,
    )
    return replace(base, **overrides)


class FakeServers:
    """Plivo and DNMS behind one httpx mock transport, recording every request."""

    def __init__(
        self,
        plivo_status=202,
        anthropic_status=200,
        tunnel_up=True,
        eleven_status=200,
        cartesia_status=200,
    ):
        self.plivo_status = plivo_status
        self.anthropic_status = anthropic_status
        self.tunnel_up = tunnel_up
        self.eleven_status = eleven_status
        self.cartesia_status = cartesia_status
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host == "api.anthropic.com":
            return httpx.Response(self.anthropic_status, json={"data": []})
        if request.url.host == "api.cartesia.ai":
            own = request.url.params.get("is_owner") == "true"
            voice = {
                "id": "a0e99841-438c-4a64-b679-ae501e7d6091",
                "name": "Riya",
                "tagline": "Warm Hindi",
                "language": "hi",
                "gender": "feminine",
                "is_owner": False,
                "status": "active",
                "accents": [{"accent": "standard-hindi", "locale": "hi-IN", "is_native": True}],
                "preview_file_url": "https://c/p.wav",
            }
            archived = {**voice, "id": "old", "status": "archived"}
            data = [] if own else [voice, archived]
            return httpx.Response(
                self.cartesia_status, json={"data": data, "has_more": False, "next_page": None}
            )
        if request.url.host == "api.elevenlabs.io":
            return httpx.Response(
                self.eleven_status,
                json={
                    "voices": [
                        {
                            "voice_id": "voice123",
                            "name": "Aanya",
                            "category": "premade",
                            "labels": {"gender": "female", "accent": "indian"},
                            "preview_url": "https://x/preview.mp3",
                        }
                    ]
                },
            )
        if request.url.host == "agent.example.ngrok.app" and request.url.path == "/ping":
            if not self.tunnel_up:
                return httpx.Response(404, text="ERR_NGROK_3200 endpoint offline")
            return httpx.Response(200, json={"ok": True, "service": "dnms-voice-agent"})
        if request.url.host == "api.plivo.com":
            if self.plivo_status >= 300:
                return httpx.Response(self.plivo_status, json={"error": "insufficient balance"})
            return httpx.Response(202, json={"message": "call fired", "request_uuid": "req-123"})
        if request.url.host == "dnms.test":
            return httpx.Response(200, json={"ok": True})
        return httpx.Response(404)

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handler))

    def to(self, host: str) -> list[httpx.Request]:
        return [r for r in self.requests if r.url.host == host]


def body(**overrides) -> StartCall:
    data = {
        "to": "+919876543210",
        "name": "Rahul",
        "mode": "test",
        "language": "en-IN",
        "voice": "priya",
        "instruction": "You are a helpful voice assistant calling about a cart. " * 2,
        "outcomes": OUTCOMES,
        "takeMessages": True,
        "ringTimeoutSecs": 25,
        "timeLimitSecs": 300,
        "resultUrl": DNMS,
        "resultToken": "one-time-token-1234567890",
    }
    return StartCall(**{**data, **overrides})


def signed_headers(token: str, url: str, form: dict[str, str]) -> dict[str, str]:
    nonce = "12345678901234567890"
    signature = get_signature_v3(
        token.encode(), construct_post_url(url, form).decode(), nonce.encode()
    ).decode()
    return {"x-plivo-signature-v3": signature, "x-plivo-signature-v3-nonce": nonce}


def request(**overrides) -> CallRequest:
    b = body()
    data = dict(
        to=b.to,
        name=b.name,
        mode=b.mode,
        language=b.language,
        voice=b.voice,
        instruction=b.instruction,
        outcomes=tuple(b.outcomes),
        take_messages=True,
        ring_timeout_secs=25,
        time_limit_secs=300,
        result_url=DNMS,
        result_token=b.resultToken,
    )
    return CallRequest(**{**data, **overrides})


# ── Plivo ────────────────────────────────────────────────────────────────


def test_stream_xml_streams_both_ways_at_8khz():
    xml = stream_xml("wss://agent.example/plivo/ws/abc")
    assert 'bidirectional="true"' in xml and "audio/x-mulaw;rate=8000" in xml
    assert "wss://agent.example/plivo/ws/abc" in xml


def test_unreached_outcomes():
    assert unreached_outcome({"CallStatus": "busy"}, False) == "busy"
    assert unreached_outcome({"CallStatus": "no-answer"}, False) == "no_answer"
    assert unreached_outcome({"CallStatus": "failed"}, False) == "failed"
    assert unreached_outcome({"CallStatus": "completed"}, True) == "failed"


def test_signature_check_accepts_plivo_and_rejects_tampering(tmp_path):
    s = settings(tmp_path)
    url = "https://agent.example.ngrok.app/plivo/answer/abc"
    form = {"CallUUID": "c-1", "From": "+918065534126"}
    headers = signed_headers(s.plivo_auth_token, url, form)
    assert signature_ok(s, url, form, headers)
    assert not signature_ok(s, url, {**form, "From": "+911111111111"}, headers)
    assert not signature_ok(s, url, form, {})


async def test_place_call_uses_the_calls_own_limits(tmp_path):
    fakes = FakeServers()
    uuid = await place_call(
        settings(tmp_path),
        "+919876543210",
        "https://a/answer",
        "https://a/hangup",
        ring_timeout_secs=25,
        time_limit_secs=300,
        client=fakes.client(),
    )
    sent = json.loads(fakes.to("api.plivo.com")[0].content)
    assert uuid == "req-123"
    assert sent["from"] == "+918065534126" and sent["to"] == "+919876543210"
    assert sent["ring_timeout"] == 25 and sent["time_limit"] == 300


# ── /calls ───────────────────────────────────────────────────────────────


async def test_a_call_is_dialled_with_answer_and_hangup_urls(tmp_path):
    fakes = FakeServers()
    svc = CallService(settings(tmp_path), fakes.client())
    res = await svc.start(body())
    assert res["status"] == "dialing" and res["requestUuid"] == "req-123"
    sent = json.loads(fakes.to("api.plivo.com")[0].content)
    assert sent["answer_url"] == f"https://agent.example.ngrok.app/plivo/answer/{res['ref']}"
    assert sent["hangup_url"].endswith(f"/plivo/hangup/{res['ref']}")


async def test_a_rejected_anthropic_key_stops_the_call_before_dialling(tmp_path):
    fakes = FakeServers(anthropic_status=401)
    svc = CallService(settings(tmp_path), fakes.client())
    res = await svc.start(body())
    assert res["reason"] == "service_problem" and "ANTHROPIC_API_KEY" in res["error"]
    assert not fakes.to("api.plivo.com")
    # Checked once, then cached.
    await svc.start(body())
    assert len(fakes.to("api.anthropic.com")) == 1


async def test_no_call_while_plivo_cant_reach_the_public_url(tmp_path):
    fakes = FakeServers(tunnel_up=False)
    svc = CallService(settings(tmp_path), fakes.client())
    assert await svc.public_link_ok() is False
    res = await svc.start(body())
    assert res["reason"] == "service_problem" and "PUBLIC_BASE_URL" in res["error"]
    assert not fakes.to("api.plivo.com")


async def test_public_link_check_reads_our_own_ping(tmp_path):
    svc = CallService(settings(tmp_path), FakeServers().client())
    assert await svc.public_link_ok() is True
    assert (
        await CallService(
            settings(tmp_path, public_base_url=None), FakeServers().client()
        ).public_link_ok()
        is None
    )


async def test_an_elevenlabs_voice_needs_a_working_key(tmp_path):
    no_key = CallService(settings(tmp_path, elevenlabs_api_key=None), FakeServers().client())
    res = await no_key.start(body(ttsProvider="elevenlabs", voice="voice123"))
    assert res["reason"] == "voice_provider_not_ready" and "isn't set" in res["error"]

    rejected = CallService(
        settings(tmp_path, elevenlabs_api_key="el-key"), FakeServers(eleven_status=401).client()
    )
    res = await rejected.start(body(ttsProvider="elevenlabs", voice="voice123"))
    assert res["reason"] == "voice_provider_not_ready" and "rejected" in res["error"]

    fakes = FakeServers()
    ok = CallService(settings(tmp_path, elevenlabs_api_key="el-key"), fakes.client())
    res = await ok.start(body(ttsProvider="elevenlabs", voice="voice123"))
    assert res["status"] == "dialing"
    session = ok.registry.get(res["ref"])
    assert session.request.tts_provider == "elevenlabs" and session.request.voice == "voice123"
    # A Sarvam call never depends on the ElevenLabs key.
    assert (await no_key.start(body()))["status"] == "dialing"


async def test_voices_lists_the_accounts_elevenlabs_voices(tmp_path):
    svc = CallService(settings(tmp_path, elevenlabs_api_key="el-key"), FakeServers().client())
    data = await svc.voices("elevenlabs")
    assert data["voices"] == [
        {
            "id": "voice123",
            "name": "Aanya",
            "category": "premade",
            "gender": "female",
            "accent": "indian",
            "age": None,
            "description": None,
            "previewUrl": "https://x/preview.mp3",
        }
    ]
    none = CallService(settings(tmp_path, elevenlabs_api_key=None), FakeServers().client())
    assert "isn't set" in (await none.voices("elevenlabs"))["error"]


async def test_a_cartesia_voice_needs_a_working_key(tmp_path):
    cid = "a0e99841-438c-4a64-b679-ae501e7d6091"
    no_key = CallService(settings(tmp_path, cartesia_api_key=None), FakeServers().client())
    res = await no_key.start(body(ttsProvider="cartesia", voice=cid))
    assert res["reason"] == "voice_provider_not_ready"
    assert res["error"] == "CARTESIA_API_KEY isn't set on the voice agent"

    rejected = CallService(
        settings(tmp_path, cartesia_api_key="sk_car_x"), FakeServers(cartesia_status=401).client()
    )
    res = await rejected.start(body(ttsProvider="cartesia", voice=cid))
    assert res["error"] == "Cartesia rejected CARTESIA_API_KEY (invalid or revoked)"

    fakes = FakeServers()
    ok = CallService(settings(tmp_path, cartesia_api_key="sk_car_x"), fakes.client())
    res = await ok.start(body(ttsProvider="cartesia", voice=cid))
    assert res["status"] == "dialing"
    assert ok.registry.get(res["ref"]).request.tts_provider == "cartesia"
    check = fakes.to("api.cartesia.ai")[0]
    assert check.headers["authorization"] == "Bearer sk_car_x"
    assert check.headers["cartesia-version"]
    # A Sarvam call never depends on the Cartesia key.
    assert (await no_key.start(body()))["status"] == "dialing"


async def test_voices_lists_cartesias_hindi_voices(tmp_path):
    svc = CallService(settings(tmp_path, cartesia_api_key="sk_car_x"), FakeServers().client())
    data = await svc.voices("cartesia")
    assert data["voices"] == [
        {
            "id": "a0e99841-438c-4a64-b679-ae501e7d6091",
            "name": "Riya",
            "category": "premade",
            "gender": "female",
            "accent": "Hindi",
            "age": None,
            "description": "Warm Hindi",
            "previewUrl": "https://c/p.wav",
        }
    ]
    none = CallService(settings(tmp_path, cartesia_api_key=None), FakeServers().client())
    assert (await none.voices("cartesia"))["error"] == "CARTESIA_API_KEY isn't set"
    down = CallService(
        settings(tmp_path, cartesia_api_key="sk_car_x"), FakeServers(cartesia_status=500).client()
    )
    assert (await down.voices("cartesia"))["error"] == "Cartesia answered 500"


def test_brand_names_in_capitals_are_said_as_words_not_spelled(tmp_path):
    import asyncio

    from pipecat.transcriptions.language import Language

    from pipeline import build_tts, speak_capitalised_words

    def say(text):
        return asyncio.run(speak_capitalised_words(text, "sentence"))

    assert say("SKELMET का helmet wall mount") == "Skelmet का helmet wall mount"
    assert say("Hi from SKELMET.") == "Hi from Skelmet."
    assert say("SKELMETका order") == "Skelmetका order"
    assert say("skelmet dot in, SKELMET's mount") == "skelmet dot in, Skelmet's mount"
    # Real acronyms are still spelled out, and mixed-case words are left alone.
    assert say("Pay by UPI, never share an OTP; MRP 4,499; NEFT") == (
        "Pay by UPI, never share an OTP; MRP 4,499; NEFT"
    )
    assert say("PLA+ and Flame Skull") == "PLA+ and Flame Skull"
    # Every voice gets it.
    s = settings(tmp_path, cartesia_api_key="sk_car_x", elevenlabs_api_key="el-key")
    for provider, voice in [
        ("sarvam", "priya"),
        ("cartesia", "a0e99841-438c-4a64-b679-ae501e7d6091"),
        ("elevenlabs", "voice123"),
    ]:
        tts = build_tts(s, provider, voice, Language.HI_IN)
        assert ("*", speak_capitalised_words) in tts._text_transforms


def test_build_tts_speaks_cartesia_in_the_calls_language(tmp_path):
    from pipecat.services.cartesia.tts import CartesiaTTSService
    from pipecat.transcriptions.language import Language

    from pipeline import WholeReplyAggregator, build_tts

    s = settings(tmp_path, cartesia_api_key="sk_car_x")
    tts = build_tts(s, "cartesia", "a0e99841-438c-4a64-b679-ae501e7d6091", Language.HI_IN)
    assert isinstance(tts, CartesiaTTSService)
    assert tts._settings.voice == "a0e99841-438c-4a64-b679-ae501e7d6091"
    assert tts._settings.model == "sonic-3.6"
    # Cartesia keeps its tone across a streamed reply, so it isn't held back like Sarvam.
    assert not isinstance(tts._text_aggregator, WholeReplyAggregator)


def test_elevenlabs_defaults_to_v4_turbo_natural_and_expressive(monkeypatch):
    for name in ("ELEVENLABS_MODEL", "ELEVENLABS_STABILITY", "ELEVENLABS_EXPRESSIVE"):
        monkeypatch.delenv(name, raising=False)
    s = load_settings()
    assert (s.elevenlabs_model, s.elevenlabs_stability, s.elevenlabs_expressive) == (
        "eleven_v4_turbo",
        0.5,
        True,
    )
    monkeypatch.setenv("ELEVENLABS_STABILITY", "7")
    assert load_settings().elevenlabs_stability == 1.0


def test_sarvam_pace_defaults_a_little_faster_and_is_clamped(monkeypatch, tmp_path):
    from pipecat.services.sarvam.tts import SarvamTTSService
    from pipecat.transcriptions.language import Language

    from pipeline import build_tts
    from settings import load_settings

    monkeypatch.delenv("SARVAM_PACE", raising=False)
    assert load_settings().sarvam_pace == 1.3
    monkeypatch.setenv("SARVAM_PACE", "5")
    assert load_settings().sarvam_pace == 2.0
    monkeypatch.setenv("SARVAM_PACE", "1.1")
    tts = build_tts(load_settings(), "sarvam", "priya", Language.HI_IN)
    assert isinstance(tts, SarvamTTSService)
    assert tts._settings.pace == 1.1


def test_sarvam_voices_a_whole_reply_in_one_piece_and_livelier(monkeypatch):
    import asyncio

    from pipecat.transcriptions.language import Language

    from pipeline import WholeReplyAggregator, build_tts
    from settings import load_settings

    monkeypatch.delenv("SARVAM_TEMPERATURE", raising=False)
    assert load_settings().sarvam_temperature == 0.8
    monkeypatch.setenv("SARVAM_TEMPERATURE", "3")
    assert load_settings().sarvam_temperature == 1.0
    monkeypatch.delenv("SARVAM_TEMPERATURE")

    tts = build_tts(load_settings(), "sarvam", "priya", Language.HI_IN)
    assert tts._settings.temperature == 0.8
    assert (tts._settings.min_buffer_size, tts._settings.max_chunk_length) == (200, 500)
    agg = tts._text_aggregator
    assert isinstance(agg, WholeReplyAggregator)

    async def run():
        said = []
        for token in ["अच्छा, ठीक है। ", "Flame Skull 3,499", " rupees का है। ", "Order कर दूँ?"]:
            said += [a async for a in agg.aggregate(token)]
        assert said == []  # nothing is voiced mid-reply, not even at a full stop
        whole = await agg.flush()
        assert whole is not None
        assert whole.text == "अच्छा, ठीक है। Flame Skull 3,499 rupees का है। Order कर दूँ?"
        assert await agg.flush() is None  # the next reply starts empty
        async for _ in agg.aggregate("Hello"):
            pass
        await agg.handle_interruption()  # a caller cutting in drops the held reply
        assert await agg.flush() is None

    asyncio.run(run())

    # ElevenLabs keeps pipecat's own sentence-by-sentence aggregator.
    s = load_settings()
    el = build_tts(s, "elevenlabs", "voice123", Language.EN_IN)
    assert not isinstance(el._text_aggregator, WholeReplyAggregator)


def test_build_tts_picks_the_provider_and_endpoint(tmp_path):
    from pipecat.services.elevenlabs.dialogue.tts import ElevenLabsDialogueTTSService
    from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
    from pipecat.services.sarvam.tts import SarvamTTSService
    from pipecat.transcriptions.language import Language

    from pipeline import build_tts

    # Eleven v4 Turbo (the default) streams through Text-to-Dialogue.
    s = settings(
        tmp_path, elevenlabs_api_key="el-key", elevenlabs_model="eleven_v4_turbo",
        elevenlabs_stability=0.5, elevenlabs_expressive=True,
    )
    v4 = build_tts(s, "elevenlabs", "voice123", Language.EN_IN)
    assert isinstance(v4, ElevenLabsDialogueTTSService)
    assert v4._settings.stability == 0.5
    flash = build_tts(
        replace(s, elevenlabs_model="eleven_flash_v2_5"), "elevenlabs", "voice123", Language.EN_IN
    )
    assert isinstance(flash, ElevenLabsTTSService)
    assert not isinstance(flash, ElevenLabsDialogueTTSService)
    assert isinstance(build_tts(s, "sarvam", "priya", Language.EN_IN), SarvamTTSService)


def test_only_eleven_v3_and_v4_voices_are_expressive(tmp_path):
    from pipeline import is_expressive

    s = settings(
        tmp_path, elevenlabs_api_key="el-key", elevenlabs_model="eleven_v4_turbo",
        elevenlabs_expressive=True,
    )
    assert is_expressive(s, "elevenlabs")
    assert not is_expressive(s, "sarvam")
    assert not is_expressive(replace(s, elevenlabs_model="eleven_flash_v2_5"), "elevenlabs")
    assert not is_expressive(replace(s, elevenlabs_expressive=False), "elevenlabs")


async def test_not_ready_without_plivo(tmp_path):
    svc = CallService(settings(tmp_path, plivo_auth_id=None), FakeServers().client())
    res = await svc.start(body())
    assert res["status"] == "failed" and "PLIVO_AUTH_ID" in res["error"]


async def test_too_many_calls_at_once_are_refused(tmp_path):
    svc = CallService(settings(tmp_path, max_active_calls=1), FakeServers().client())
    assert (await svc.start(body()))["status"] == "dialing"
    assert (await svc.start(body()))["reason"] == "too_many_calls"


async def test_results_only_go_to_allowed_urls(tmp_path):
    svc = CallService(
        settings(tmp_path, result_url_prefixes=("https://dnms.digitallynext.com/",)),
        FakeServers().client(),
    )
    assert (await svc.start(body()))["reason"] == "result_url_not_allowed"


async def test_a_refused_call_is_reported_to_dnms_as_failed(tmp_path):
    fakes = FakeServers(plivo_status=402)
    svc = CallService(settings(tmp_path), fakes.client())
    res = await svc.start(body())
    assert res["status"] == "failed"
    posted = json.loads(fakes.to("dnms.test")[-1].content)
    assert posted["status"] == "failed" and "insufficient balance" in posted["error"]
    assert posted["token"] == "one-time-token-1234567890"
    assert fakes.to("dnms.test")[-1].headers["authorization"] == "Bearer service-key"


async def test_finalize_reports_once_with_transcript(tmp_path):
    fakes = FakeServers()
    svc = CallService(settings(tmp_path), fakes.client(), CallLog(tmp_path))
    session = CallSession(request=request())
    session.connected = True
    session.connected_at = 1.0
    session.ended_at = 43.0
    session.outcome = "converted"
    session.summary = "They will order tonight."
    session.transcript = [("Agent", "Hello Rahul"), ("Rahul", "Hi")]
    await svc.finalize(session, "completed")
    await svc.finalize(session, "completed")
    posted = [json.loads(r.content) for r in fakes.to("dnms.test")]
    assert len(posted) == 1
    assert posted[0]["outcome"] == "converted" and posted[0]["durationSec"] == 42
    assert posted[0]["transcript"] == "[Agent] Hello Rahul\n[Rahul] Hi"
    assert (tmp_path / "calls.jsonl").read_text(encoding="utf-8").count("\n") == 1


async def test_dry_run_pretends_a_call_and_reports_it(tmp_path, monkeypatch):
    fakes = FakeServers()
    svc = CallService(settings(tmp_path, plivo_auth_id=None, dry_run=True), fakes.client())
    res = await svc.start(body())
    assert res["dryRun"] is True
    # Run the pretend call now, without its pauses (start() also scheduled one in the background).
    monkeypatch.setattr(calls.asyncio, "sleep", AsyncMock())
    await svc._simulate(svc.registry.get(res["ref"]))
    statuses = [json.loads(r.content)["status"] for r in fakes.to("dnms.test")]
    assert statuses == ["in_progress", "completed"]
    assert not fakes.to("api.plivo.com")


def test_calls_endpoint_needs_the_service_key(tmp_path, monkeypatch):
    monkeypatch.setattr(calls, "_service", CallService(settings(tmp_path), FakeServers().client()))
    app = FastAPI()
    app.include_router(calls.router)
    client = TestClient(app)
    payload = body().model_dump()
    assert client.post("/calls", json=payload).status_code == 401
    assert (
        client.post("/calls", json=payload, headers={"Authorization": "Bearer nope"}).status_code
        == 401
    )
    ok = client.post("/calls", json=payload, headers={"Authorization": "Bearer service-key"})
    assert ok.status_code == 200 and ok.json()["status"] == "dialing"
    assert (
        client.post(
            "/calls",
            json={**payload, "to": "98765"},
            headers={"Authorization": "Bearer service-key"},
        ).status_code
        == 422
    )


def test_health_says_what_is_missing(tmp_path, monkeypatch):
    monkeypatch.setattr(
        calls,
        "_service",
        CallService(settings(tmp_path, plivo_auth_token=None), FakeServers().client()),
    )
    app = FastAPI()
    app.include_router(calls.router)
    data = TestClient(app).get("/health").json()
    assert data["plivo"] is False and "PLIVO_AUTH_TOKEN" in data["missing"]


def test_hangup_before_connecting_reports_no_answer(tmp_path, monkeypatch):
    fakes = FakeServers()
    svc = CallService(settings(tmp_path), fakes.client())
    monkeypatch.setattr(calls, "_service", svc)
    session = CallSession(request=request())
    svc.registry.add(session)
    app = FastAPI()
    app.include_router(calls.router)
    url = f"https://agent.example.ngrok.app/plivo/hangup/{session.ref}"
    form = {"CallStatus": "no-answer", "CallUUID": "c-1"}
    res = TestClient(app).post(
        f"/plivo/hangup/{session.ref}", data=form, headers=signed_headers("plivo-token", url, form)
    )
    assert res.status_code == 200
    assert json.loads(fakes.to("dnms.test")[-1].content)["status"] == "no_answer"


# ── Tools and transcript ─────────────────────────────────────────────────


def params(session: CallSession, **arguments):
    return SimpleNamespace(
        app_resources=CallResources(session=session),
        arguments=arguments,
        result_callback=AsyncMock(),
        llm=SimpleNamespace(push_frame=AsyncMock()),
    )


async def test_save_message_keeps_every_part():
    session = CallSession(request=request())
    await save_message(params(session, message="Send the price list"))
    await save_message(params(session, message="on WhatsApp"))
    assert session.message == "Send the price list\non WhatsApp"


async def test_end_call_records_the_outcome_and_ends_the_pipeline():
    session = CallSession(request=request())
    p = params(session, outcome="converted", summary="Will order tonight.")
    await end_call(p)
    assert session.outcome == "converted" and session.summary == "Will order tonight."
    assert isinstance(p.llm.push_frame.call_args.args[0], EndWorkerFrame)


async def test_end_call_drops_an_outcome_dnms_did_not_offer():
    session = CallSession(request=request())
    await end_call(params(session, outcome="made_up", summary="x"))
    assert session.outcome is None


def test_tools_follow_the_request():
    names = [t.name for t in build_tools(("converted", "voicemail"), True)]
    assert names == ["save_message", "end_call"]
    only_end = build_tools(("converted", "voicemail"), False)
    assert [t.name for t in only_end] == ["end_call"]
    assert only_end[0].properties["outcome"]["enum"] == ["converted", "voicemail"]


def test_build_transcript_tags_each_speaker_and_skips_instructions():
    lines = build_transcript(
        [
            {"role": "developer", "content": "Start the call"},
            {"role": "assistant", "content": "Hello Rahul"},
            {"role": "user", "content": "Hi"},
            {
                "role": "assistant",
                "content": "",
                "tool_calls": [
                    {"function": {"name": "end_call", "arguments": '{"outcome":"converted"}'}}
                ],
            },
        ],
        "Rahul",
    )
    assert lines == [
        ("Agent", "Hello Rahul"),
        ("Rahul", "Hi"),
        ("tool: end_call", '{"outcome":"converted"}'),
    ]


def test_build_transcript_drops_expression_tags():
    lines = build_transcript(
        [{"role": "assistant", "content": "<<warm>> Oh nice, [[chuckle]] that's ^^great^^ news."}],
        "Rahul",
    )
    assert lines == [("Agent", "Oh nice, that's great news.")]


@pytest.mark.parametrize("missing", ["to", "instruction", "outcomes"])
def test_start_call_needs_its_fields(missing):
    data = body().model_dump()
    data.pop(missing)
    with pytest.raises(ValueError):
        StartCall(**data)
