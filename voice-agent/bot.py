#
# Based on the sorry_call / asap_call agents (Pipecat CLI scaffold: pipecat init -t plivo -t smallwebrtc).
#
"""DNMS voice agent service.

One server, two ways in:

- Real calls: DNMS POSTs /calls; Plivo dials the number and streams the call audio to
  /plivo/ws/<ref> (see calls.py). The result goes back to DNMS.
- Browser test: open http://localhost:7862 and talk to the agent. It runs on the instructions in
  DEMO_INSTRUCTION_FILE (copy them from DNMS: Voice Agent -> Scripts -> Preview). Needs only the
  Sarvam and Anthropic keys; nothing is posted anywhere.

Run it with::

    uv run bot.py --port 7862
"""

import time

from dotenv import load_dotenv
from loguru import logger
from pipecat.runner.types import RunnerArguments
from pipecat.runner.utils import create_transport
from pipecat.transports.base_transport import TransportParams

load_dotenv(override=True)

from calls import router  # noqa: E402  (reads the environment loaded above)
from pipeline import run_bot  # noqa: E402
from session import CallRequest, CallSession  # noqa: E402
from settings import load_settings  # noqa: E402
from tools import CallResources  # noqa: E402

SAMPLE_INSTRUCTION = """You are a friendly voice assistant testing the line. Greet the caller, say this is a browser test of the DNMS voice agent, ask how they are, chat for a turn or two, then say goodbye and call end_call with outcome done.

Your responses will be spoken aloud, so avoid emojis, bullet points, or other formatting. Keep each reply to one or two short sentences."""


async def bot(runner_args: RunnerArguments):
    """Dev-runner entry point: a demo call in the browser (WebRTC)."""
    settings = load_settings()
    transport = await create_transport(
        runner_args,
        {"webrtc": lambda: TransportParams(audio_in_enabled=True, audio_out_enabled=True)},
    )
    instruction = SAMPLE_INSTRUCTION
    if settings.demo_instruction_file:
        try:
            instruction = settings.demo_instruction_file.read_text(encoding="utf-8")
        except OSError as e:
            logger.warning(f"Can't read DEMO_INSTRUCTION_FILE ({e}); using the sample.")
    session = CallSession(
        request=CallRequest(
            to="+910000000000",
            name="Browser test",
            mode="test",
            language=settings.demo_language,
            voice=settings.demo_voice,
            tts_provider=settings.demo_tts_provider,
            instruction=instruction,
            outcomes=(
                "converted",
                "will_order_later",
                "needs_help",
                "not_interested",
                "callback_later",
                "do_not_call",
                "wrong_person",
                "voicemail",
                "done",
            ),
            take_messages=True,
            ring_timeout_secs=30,
            time_limit_secs=480,
            result_url=None,
            result_token=None,
        ),
        demo=True,
    )
    session.connected_at = time.time()
    await run_bot(
        transport,
        CallResources(session=session),
        settings,
        sample_rate=16000,
        handle_sigint=runner_args.handle_sigint,
    )
    logger.info(
        f"Browser test ended: {session.outcome or 'hung_up'}. Summary: {session.summary or '-'}\n"
        f"{session.transcript_text()}"
    )


if __name__ == "__main__":
    from pipecat.runner.run import app, main

    app.include_router(router)
    main()
