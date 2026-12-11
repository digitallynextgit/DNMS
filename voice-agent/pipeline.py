"""The voice pipeline for one call: Sarvam speech-to-text -> Claude -> Sarvam, ElevenLabs or
Cartesia text-to-speech."""

import re
from collections.abc import AsyncIterator

from loguru import logger
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema
from pipecat.audio.turn.smart_turn.local_smart_turn_v3 import LocalSmartTurnAnalyzerV3
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.expressive.expression import ExpressionDelivery, ExpressionSound
from pipecat.expressive.formatter import strip_expression_tags
from pipecat.expressive.policy import ExpressionGuidance, ExpressionPolicy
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
from pipecat.services.cartesia.tts import CartesiaTTSService
from pipecat.services.elevenlabs.dialogue.tts import ElevenLabsDialogueTTSService
from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
from pipecat.services.sarvam.stt import SarvamSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.services.tts_service import TTSService
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import BaseTransport
from pipecat.turns.user_stop.turn_analyzer_user_turn_stop_strategy import (
    TurnAnalyzerUserTurnStopStrategy,
)
from pipecat.turns.user_turn_strategies import UserTurnStrategies
from pipecat.utils.text.base_text_aggregator import Aggregation, TextType
from pipecat.utils.text.simple_text_aggregator import SimpleTextAggregator
from pipecat.workers.runner import WorkerRunner

from barge_in import CallerTurnStartStrategy
from settings import Settings
from tools import CallResources, build_tools

# Ends a call where nobody speaks (dead air, a muted phone) instead of holding the line.
IDLE_TIMEOUT_SECS = 45

START_CALL = "They have just picked up the phone. Start the call (step 1)."

# What the agent may put in its voice on Eleven v3/v4: the tones of a friendly person on a
# support or sales call. Nothing sad or dramatic, no sighs or breaths on a sales call.
EXPRESSION_POLICY = ExpressionPolicy(
    guidance=[
        ExpressionGuidance.MATCH_STYLE,
        ExpressionGuidance.SLOW_FOR_DETAILS,
        "Sound like a friendly person from the brand's team, not an announcer: mostly your "
        "normal voice, a warm or happy tone when it fits, a light chuckle only if they joke.",
    ],
    delivery=[
        ExpressionDelivery.WARM,
        ExpressionDelivery.EXCITED,
        ExpressionDelivery.CALM,
        ExpressionDelivery.SYMPATHETIC,
        ExpressionDelivery.APOLOGETIC,
        ExpressionDelivery.GRATEFUL,
        ExpressionDelivery.CURIOUS,
        ExpressionDelivery.CONFIDENT,
        ExpressionDelivery.SLOW,
    ],
    sounds=[ExpressionSound.CHUCKLE, ExpressionSound.LAUGH],
)


class WholeReplyAggregator(SimpleTextAggregator):
    """Holds the agent's whole reply and hands it to the voice in one piece when the reply ends.

    Sarvam voices each piece of text on its own, so a reply sent sentence by sentence restarts its
    tone at every sentence and sounds cut up. One piece flows like a person talking; it starts a
    moment later, which is fine for replies of one or two short sentences.
    """

    async def aggregate(self, text: str) -> AsyncIterator[Aggregation]:
        self._text += text
        return
        yield  # an async generator that never yields: flush() at the reply's end gives the text


# A word of five or more capital letters, e.g. a brand written as "SKELMET".
# Bounded by non-Latin letters, not \b, so "SKELMETका" (Hindi straight after) still matches.
CAPITALISED_WORD = re.compile(r"(?<![A-Za-z])[A-Z]{5,}(?![A-Za-z])")


async def speak_capitalised_words(text: str, text_type: str) -> str:
    """Turns "SKELMET" into "Skelmet" for the voice, which otherwise spells a word in capitals
    letter by letter. Short acronyms (UPI, OTP, MRP, NEFT) are still spelled out. Only what is
    spoken changes: the transcript keeps the text as written."""
    return CAPITALISED_WORD.sub(lambda m: m.group(0).capitalize(), text)


def uses_dialogue_endpoint(model: str) -> bool:
    """Eleven v3 and v4 models stream only through ElevenLabs' Text-to-Dialogue endpoint."""
    return model.startswith(("eleven_v3", "eleven_v4"))


def is_expressive(settings: Settings, provider: str) -> bool:
    """Whether the call's voice performs expression tags (and the agent is taught them)."""
    return (
        provider == "elevenlabs"
        and settings.elevenlabs_expressive
        and uses_dialogue_endpoint(settings.elevenlabs_model)
    )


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
            # The context keeps the expression tags the agent wrote; the transcript is the words.
            text = strip_expression_tags(text).strip() if text else ""
            if text:
                lines.append(("Agent", text))
            for call in msg.get("tool_calls") or []:
                fn = call.get("function") or {}
                lines.append((f"tool: {fn.get('name', '?')}", str(fn.get("arguments", ""))))
    return lines


def user_aggregator_params() -> LLMUserAggregatorParams:
    # Their turn starts on speech while the agent is quiet, but only real words (not a cough,
    # the TV or "haan ji") cut the agent off mid-sentence: see barge_in.py.
    # Smart Turn (Pipecat's default) hears whether they've finished a thought, the way a person
    # does: it answers quickly after "Yes, go ahead." and waits through "I was thinking... maybe".
    return LLMUserAggregatorParams(
        vad_analyzer=SileroVADAnalyzer(),
        user_turn_strategies=UserTurnStrategies(
            start=[CallerTurnStartStrategy()],
            stop=[TurnAnalyzerUserTurnStopStrategy(turn_analyzer=LocalSmartTurnAnalyzerV3())],
        ),
    )


def build_tts(settings: Settings, provider: str, voice: str, lang: Language) -> TTSService:
    """The call's voice, which says brand names in capitals as words."""
    tts = provider_tts(settings, provider, voice, lang)
    tts.add_text_transformer(speak_capitalised_words)
    return tts


def provider_tts(settings: Settings, provider: str, voice: str, lang: Language) -> TTSService:
    """The voice: Sarvam (bulbul v3) by default, or ElevenLabs or Cartesia when the project picks it."""
    if provider == "cartesia":
        # Cartesia streams the reply sentence by sentence in one context, so its tone carries
        # across sentences: no need to hold the whole reply as Sarvam does.
        return CartesiaTTSService(
            api_key=settings.cartesia_api_key or "",
            settings=CartesiaTTSService.Settings(
                voice=voice, model=settings.cartesia_model, language=lang
            ),
        )
    if provider == "elevenlabs":
        model = settings.elevenlabs_model
        # Only Hindi is pinned: for English the model follows what it's given, so Hinglish lines
        # keep their Hindi words.
        language = Language.HI if lang == Language.HI_IN else None
        if uses_dialogue_endpoint(model):
            return ElevenLabsDialogueTTSService(
                api_key=settings.elevenlabs_api_key or "",
                settings=ElevenLabsDialogueTTSService.Settings(
                    voice=voice,
                    model=model,
                    language=language,
                    stability=settings.elevenlabs_stability,
                ),
            )
        return ElevenLabsTTSService(
            api_key=settings.elevenlabs_api_key or "",
            settings=ElevenLabsTTSService.Settings(
                voice=voice,
                model=model,
                language=language,
                stability=settings.elevenlabs_stability,
                similarity_boost=0.8,
            ),
        )
    tts = SarvamTTSService(
        api_key=settings.sarvam_api_key or "",
        settings=SarvamTTSService.Settings(
            model="bulbul:v3",
            voice=voice,
            language=lang,
            pace=settings.sarvam_pace,
            temperature=settings.sarvam_temperature,
            # A whole reply is voiced as one piece (WholeReplyAggregator), so let Sarvam take it
            # all at once instead of cutting it at 150 characters.
            min_buffer_size=200,
            max_chunk_length=500,
        ),
    )
    # SENTENCE type: flush() only hands back held text in sentence mode.
    tts._text_aggregator = WholeReplyAggregator(
        aggregation_type=TextType.SENTENCE, language=tts._text_aggregator.language
    )
    return tts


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
            enable_expressive_conversation=is_expressive(settings, req.tts_provider),
            expression_policy=(
                EXPRESSION_POLICY if is_expressive(settings, req.tts_provider) else None
            ),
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
