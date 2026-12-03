"""When the caller's turn starts: what a person on the phone would treat as being interrupted.

Pipecat's default starts the caller's turn, and cuts the agent off, on any voice activity. On a
phone that includes a cough, a horn, a TV in the room or a "haan ji" said just to show they're
listening, so the agent stopped mid-sentence and then answered the noise. Here, while the agent
has the floor only real words interrupt it; while it's quiet, any speech starts their turn at
once, so Smart Turn still hears when they've finished.
"""

import time

from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    Frame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
)
from pipecat.turns.user_start.base_user_turn_start_strategy import BaseUserTurnStartStrategy

# Said to show they're listening, not to take the turn: "haan ji", "okay okay", "accha theek".
BACKCHANNEL_WORDS = frozenset(
    """
    ok okay okk k yes yeah yep yup ya yaa hmm hm hmmm mm mhm mmhmm uh huh uhhuh ah oh right sure
    alright fine cool got haan han ha ji jee achha acha accha theek thik sahi bilkul
    हाँ हां हा जी ठीक अच्छा अच्छी ओके ओक हम्म हम हूँ हुं सही बिलकुल बिल्कुल यस
    """.split()
)

_PUNCTUATION = ".,!?;:।…\"'()-"


def content_words(text: str) -> int:
    """How many words in `text` say something: every word that isn't a backchannel."""
    words = (w.strip(_PUNCTUATION).lower() for w in text.split())
    return sum(1 for w in words if w and w not in BACKCHANNEL_WORDS)


class CallerTurnStartStrategy(BaseUserTurnStartStrategy):
    """Starts the caller's turn the way a person on the phone hears it.

    The agent has the floor while it's speaking, while its answer is on the way (`reply_wait_secs`
    after the caller's turn ends) and during the opening line. Then only `min_words` words that
    aren't backchannels interrupt it; anything shorter is dropped and it keeps talking. The rest
    of the time, voice activity or any transcript starts their turn at once.
    """

    def __init__(
        self,
        *,
        min_words: int = 2,
        reply_wait_secs: float = 3.0,
        opening_secs: float = 10.0,
        **kwargs,
    ):
        super().__init__(**kwargs)
        self._min_words = min_words
        self._reply_wait_secs = reply_wait_secs
        self._bot_speaking = False
        # The agent speaks first; noise as they pick up mustn't cut off its greeting.
        self._floor_until = time.monotonic() + opening_secs

    def agent_has_the_floor(self) -> bool:
        return self._bot_speaking or time.monotonic() < self._floor_until

    async def handle_user_turn_started(self):
        await super().handle_user_turn_started()
        self._floor_until = 0.0

    async def handle_user_turn_stopped(self):
        await super().handle_user_turn_stopped()
        self._floor_until = time.monotonic() + self._reply_wait_secs

    async def process_frame(self, frame: Frame):
        if isinstance(frame, BotStartedSpeakingFrame):
            self._bot_speaking = True
        elif isinstance(frame, BotStoppedSpeakingFrame):
            self._bot_speaking = False
            self._floor_until = 0.0
        elif isinstance(frame, VADUserStartedSpeakingFrame):
            if not self.agent_has_the_floor():
                await self.report_user_turn_started()
        elif isinstance(frame, TranscriptionFrame) and frame.text.strip():
            if not self.agent_has_the_floor() or content_words(frame.text) >= self._min_words:
                await self.report_user_turn_started()
            else:
                await self.trigger_reset_aggregation()
