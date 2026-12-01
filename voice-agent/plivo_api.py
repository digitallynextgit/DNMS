"""Plivo: placing the outbound call, the answer XML, callback signatures and hang-up reasons."""

from collections.abc import Mapping
from xml.sax.saxutils import escape

import httpx
from loguru import logger
from plivo.utils.signature_v3 import validate_v3_signature

from settings import Settings

PLIVO_API = "https://api.plivo.com/v1/Account"


class PlivoError(Exception):
    pass


async def place_call(
    settings: Settings,
    to_e164: str,
    answer_url: str,
    hangup_url: str,
    *,
    ring_timeout_secs: int,
    time_limit_secs: int,
    client: httpx.AsyncClient | None = None,
) -> str:
    """Starts an outbound call; Plivo fetches answer_url when they pick up.

    Returns Plivo's request_uuid.
    """
    body = {
        "from": settings.plivo_from_number,
        "to": to_e164,
        "answer_url": answer_url,
        "answer_method": "POST",
        "hangup_url": hangup_url,
        "hangup_method": "POST",
        "ring_timeout": ring_timeout_secs,
        "time_limit": time_limit_secs,
    }
    url = f"{PLIVO_API}/{settings.plivo_auth_id}/Call/"
    auth = (settings.plivo_auth_id or "", settings.plivo_auth_token or "")
    own_client = client is None
    client = client or httpx.AsyncClient(timeout=15.0)
    try:
        res = await client.post(url, json=body, auth=auth)
    except httpx.HTTPError as e:
        raise PlivoError(f"Plivo unreachable: {e}") from e
    finally:
        if own_client:
            await client.aclose()
    try:
        data = res.json()
    except ValueError:
        data = {}
    if res.status_code >= 300 or not data.get("request_uuid"):
        raise PlivoError(data.get("error") or data.get("message") or f"HTTP {res.status_code}")
    return str(data["request_uuid"])


def stream_xml(ws_url: str) -> str:
    """Answer XML: stream both directions of the call audio to our WebSocket (8 kHz μ-law)."""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n'
        '  <Stream bidirectional="true" keepCallAlive="true" '
        f'contentType="audio/x-mulaw;rate=8000">{escape(ws_url)}</Stream>\n'
        "</Response>"
    )


HANGUP_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<Response><Hangup/></Response>'


def signature_ok(
    settings: Settings, url: str, form: Mapping[str, str], headers: Mapping[str, str]
) -> bool:
    """Checks X-Plivo-Signature-V3 on a POST callback. `url` must be the public URL Plivo called."""
    signature = headers.get("x-plivo-signature-v3")
    nonce = headers.get("x-plivo-signature-v3-nonce")
    if not (signature and nonce and settings.plivo_auth_token):
        return False
    try:
        return validate_v3_signature(
            "POST", url, nonce, settings.plivo_auth_token, signature, dict(form)
        )
    except Exception as e:  # the SDK raises on malformed input
        logger.warning(f"Plivo signature check failed to run: {e}")
        return False


def unreached_outcome(form: Mapping[str, str], answered: bool) -> str:
    """Maps a hang-up callback for a call that never reached the agent to an outcome."""
    status = (form.get("CallStatus") or "").lower()
    cause = (form.get("HangupCauseName") or form.get("HangupCause") or "").lower()
    if status == "failed":
        return "failed"
    if "busy" in status or "busy" in cause or "reject" in cause or "declin" in cause:
        return "busy"
    if status in {"no-answer", "timeout"} or any(
        word in cause for word in ("no answer", "timeout", "unanswered", "unavailable")
    ):
        return "no_answer"
    # Picked up, but the audio stream never connected: our side failed.
    return "failed" if answered or status == "completed" else "no_answer"
