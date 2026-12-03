from unittest.mock import AsyncMock

import pytest
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
)

from barge_in import CallerTurnStartStrategy, content_words


def strategy(**kwargs) -> CallerTurnStartStrategy:
    s = CallerTurnStartStrategy(opening_secs=0, **kwargs)
    s.report_user_turn_started = AsyncMock()
    s.trigger_reset_aggregation = AsyncMock()
    return s


def said(text: str) -> TranscriptionFrame:
    return TranscriptionFrame(text, "caller", "2026-12-03T10:00:00")


@pytest.mark.parametrize(
    ("text", "words"),
    [
        ("Haan ji, okay.", 0),
        ("accha theek hai", 1),
        ("हाँ जी, ठीक है।", 1),
        ("Wait, how much is it?", 5),
        ("नहीं, मुझे नहीं चाहिए", 4),
    ],
)
def test_backchannels_are_not_counted(text, words):
    assert content_words(text) == words


async def test_speech_starts_their_turn_while_the_agent_is_quiet():
    s = strategy()
    await s.process_frame(VADUserStartedSpeakingFrame())
    s.report_user_turn_started.assert_awaited_once()


async def test_noise_does_not_cut_the_agent_off():
    s = strategy()
    await s.process_frame(BotStartedSpeakingFrame())
    await s.process_frame(VADUserStartedSpeakingFrame())
    s.report_user_turn_started.assert_not_awaited()


async def test_a_backchannel_is_dropped_and_the_agent_keeps_talking():
    s = strategy()
    await s.process_frame(BotStartedSpeakingFrame())
    await s.process_frame(said("Haan ji, accha theek hai."))
    s.report_user_turn_started.assert_not_awaited()
    s.trigger_reset_aggregation.assert_awaited_once()


async def test_real_words_interrupt_the_agent():
    s = strategy()
    await s.process_frame(BotStartedSpeakingFrame())
    await s.process_frame(said("Wait, how much is it?"))
    s.report_user_turn_started.assert_awaited_once()


async def test_the_floor_is_held_while_the_answer_is_on_the_way():
    s = strategy(reply_wait_secs=60)
    await s.handle_user_turn_stopped()
    await s.process_frame(VADUserStartedSpeakingFrame())
    s.report_user_turn_started.assert_not_awaited()

    # Once the agent has spoken and stopped, it's their turn again.
    await s.process_frame(BotStartedSpeakingFrame())
    await s.process_frame(BotStoppedSpeakingFrame())
    await s.process_frame(VADUserStartedSpeakingFrame())
    s.report_user_turn_started.assert_awaited_once()


async def test_noise_as_they_pick_up_does_not_cut_off_the_greeting():
    s = CallerTurnStartStrategy(opening_secs=60)
    s.report_user_turn_started = AsyncMock()
    s.trigger_reset_aggregation = AsyncMock()
    await s.process_frame(VADUserStartedSpeakingFrame())
    await s.process_frame(said("Hello?"))
    s.report_user_turn_started.assert_not_awaited()
