-- Voice agent: pick who speaks (Sarvam or ElevenLabs) per project, and optionally per script.
ALTER TABLE "project_voice_agents" ADD COLUMN IF NOT EXISTS "tts_provider" TEXT NOT NULL DEFAULT 'sarvam';
ALTER TABLE "voice_scripts" ADD COLUMN IF NOT EXISTS "tts_provider" TEXT;
