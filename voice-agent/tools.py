"""The agent's tools: save a message for the team, and end the call with an outcome."""

from dataclasses import dataclass

from loguru import logger
from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.frames.frames import EndWorkerFrame, FunctionCallResultProperties
from pipecat.services.llm_service import FunctionCallParams

from session import CallSession

MAX_MESSAGE_CHARS = 2000
MAX_SUMMARY_CHARS = 1500


@dataclass
class CallResources:
    """Passed to the pipeline worker as app_resources; tools read it from params."""

    session: CallSession


async def save_message(params: FunctionCallParams) -> None:
    res: CallResources = params.app_resources
    text = str(params.arguments.get("message", "")).strip()
    if not text:
        await params.result_callback({"error": "The message was empty; nothing was saved."})
        return
    previous = res.session.message
    res.session.message = (f"{previous}\n{text}" if previous else text)[:MAX_MESSAGE_CHARS]
    logger.info(f"Call {res.session.ref}: message saved ({len(text)} chars)")
    await params.result_callback({"saved": True})


async def end_call(params: FunctionCallParams) -> None:
    res: CallResources = params.app_resources
    allowed = res.session.request.outcomes
    outcome = str(params.arguments.get("outcome", "")).strip()
    # An outcome DNMS didn't offer is dropped rather than guessed; the summary still says what happened.
    res.session.outcome = outcome if outcome in allowed else None
    res.session.summary = str(params.arguments.get("summary", ""))[:MAX_SUMMARY_CHARS] or None
    logger.info(f"Call {res.session.ref} ending: {res.session.outcome}")
    # Nothing more to say: the goodbye was spoken before the call. Queued speech flushes first.
    await params.result_callback(
        {"ok": True}, properties=FunctionCallResultProperties(run_llm=False)
    )
    await params.llm.push_frame(EndWorkerFrame(reason=res.session.outcome or "ended"))


def build_tools(outcomes: tuple[str, ...], take_messages: bool) -> list[FunctionSchema]:
    tools = [
        FunctionSchema(
            name="end_call",
            description=(
                "Hang up. Call this after saying goodbye, once the conversation is over. "
                "Choose the outcome that best fits what they said; the instructions explain each."
            ),
            properties={
                "outcome": {"type": "string", "enum": list(outcomes)},
                "summary": {
                    "type": "string",
                    "description": (
                        "Two to four plain English sentences for the team: how they reacted, "
                        "what they said, any question or objection, and what was agreed next."
                    ),
                },
            },
            required=["outcome", "summary"],
            handler=end_call,
        )
    ]
    if take_messages:
        tools.insert(
            0,
            FunctionSchema(
                name="save_message",
                description=(
                    "Save something they want passed on to the team. Use their own words as "
                    "closely as you can. Call it again if they add more."
                ),
                properties={
                    "message": {"type": "string", "description": "Their message, in their words."}
                },
                required=["message"],
                handler=save_message,
            ),
        )
    return tools
