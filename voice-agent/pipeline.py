"""The voice pipeline for one call: Sarvam speech-to-text -> Claude -> Sarvam text-to-speech."""

from loguru import logger
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.frames.frames import LLMRunFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import (
    LLMContext,
    LLMSpecificMessage,
    standard_message_text,
)
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.services.anthropic.llm import AnthropicLLMService
from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
from pipecat.services.sarvam.stt import SarvamSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.services.tts_service import TTSService
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import BaseTransport
from pipecat.turns.user_stop.speech_timeout_user_turn_stop_strategy import (
    SpeechTimeoutUserTurnStopStrategy,
)
from pipecat.turns.user_turn_strategies import UserTurnStrategies
from pipecat.workers.runner import WorkerRunner

from settings import Settings
from tools import CallResources, build_tools

# Ends a call where nobody speaks (dead air, a muted phone) instead of holding the line.
IDLE_TIMEOUT_SECS = 45
# How long a pause ends their turn. The strategy waits for a pause *and* a transcript.
USER_PAUSE_SECS = 1.0

START_CALL = "They have just picked up the phone. Start the call (step 1)."


def language(code: str) -> Language:
    try:
        return Language(code)
    except ValueError:
        logger.warning(f"Unknown language {code!r}; using en-IN")
        return Language.EN_IN


def build_transcript(messages: list, their_name: str) -> list[tuple[str, str]]:
    """The conversation as (speaker, text) lines: what the agent said, what they said, and the
    tools the agent used. The instructions and tool results are left out."""
    lines: list[tuple[str, str]] = []
    for msg in messages:
        if isinstance(msg, LLMSpecificMessage) or not isinstance(msg, dict):
            continue
        role = msg.get("role")
        text = standard_message_text(msg).strip()
        if role == "user" and text:
            lines.append((their_name, text))
        elif role == "assistant":
            if text:
                lines.append(("Agent", text))
            for call in msg.get("tool_calls") or []:
                fn = call.get("function") or {}
                lines.append((f"tool: {fn.get('name', '?')}", str(fn.get("arguments", ""))))
    return lines


def user_aggregator_params() -> LLMUserAggregatorParams:
    return LLMUserAggregatorParams(
        vad_analyzer=SileroVADAnalyzer(),
        user_turn_strategies=UserTurnStrategies(
            stop=[SpeechTimeoutUserTurnStopStrategy(user_speech_timeout=USER_PAUSE_SECS)]
        ),
    )


def build_tts(settings: Settings, provider: str, voice: str, lang: Language) -> TTSService:
    """The voice: Sarvam (bulbul v3) by default, or ElevenLabs when the project picks it."""
    if provider == "elevenlabs":
        return ElevenLabsTTSService(
            api_key=settings.elevenlabs_api_key or "",
            settings=ElevenLabsTTSService.Settings(
                voice=voice,
                model=settings.elevenlabs_model,
                # Only Hindi is pinned: for English the model follows what it's given, so
                # Hinglish lines keep their Hindi words.
                language=Language.HI if lang == Language.HI_IN else None,
            ),
        )
    return SarvamTTSService(
        api_key=settings.sarvam_api_key or "",
        settings=SarvamTTSService.Settings(model="bulbul:v3", voice=voice, language=lang),
    )


def build_services(
    settings: Settings,
    instruction: str,
    language_code: str,
    voice: str,
    tts_provider: str = "sarvam",
) -> tuple[SarvamSTTService, TTSService, AnthropicLLMService]:
    """Speech-to-text, text-to-speech and the LLM for one call."""
    lang = language(language_code)
    stt = SarvamSTTService(
        api_key=settings.sarvam_api_key or "",
        mode=settings.sarvam_stt_mode,  # type: ignore[arg-type]
        settings=SarvamSTTService.Settings(language=lang),
    )
    tts = build_tts(settings, tts_provider, voice, lang)
    llm = AnthropicLLMService(
        api_key=settings.anthropic_api_key or "",
        settings=AnthropicLLMService.Settings(
            model=settings.anthropic_model,
            system_instruction=instruction,
            # Short spoken turns: no thinking pass, low effort, for the lowest latency.
            thinking=AnthropicLLMService.ThinkingConfig(type="disabled"),
            effort="low",
            max_tokens=600,
        ),
    )
    return stt, tts, llm


async def run_bot(
    transport: BaseTransport,
    resources: CallResources,
    settings: Settings,
    *,
    sample_rate: int,
    handle_sigint: bool = False,
) -> None:
    """Runs one conversation until the call ends. The outcome is left on resources.session."""
    session = resources.session
    req = session.request
    logger.info(
        f"Starting call {session.ref} ({req.mode}, {req.language}, {req.tts_provider}:{req.voice})"
    )

    stt, tts, llm = build_services(
        settings, req.instruction, req.language, req.voice, req.tts_provider
    )
    context = LLMContext(
        tools=ToolsSchema(standard_tools=build_tools(req.outcomes, req.take_messages))
    )
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        context, user_params=user_aggregator_params()
    )

    pipeline = Pipeline(
        [
            transport.input(),
            stt,
            user_aggregator,
            llm,
            tts,
            transport.output(),
            assistant_aggregator,
        ]
    )

    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(
            enable_metrics=True,
            enable_usage_metrics=True,
            audio_in_sample_rate=sample_rate,
            audio_out_sample_rate=sample_rate,
        ),
        app_resources=resources,
        idle_timeout_secs=IDLE_TIMEOUT_SECS,
    )

    runner = WorkerRunner(handle_sigint=handle_sigint)
    await runner.add_workers(worker)

    @transport.event_handler("on_client_connected")
    async def on_client_connected(transport, client):
        logger.info(f"Call {session.ref}: connected")
        context.add_message({"role": "developer", "content": START_CALL})
        await worker.queue_frames([LLMRunFrame()])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        logger.info(f"Call {session.ref}: disconnected")
        await runner.cancel()

    try:
        await runner.run()
    finally:
        session.transcript = build_transcript(context.get_messages(), req.name)
