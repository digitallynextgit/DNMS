-- Voice agent: details the agent may use about a contact / on a call (e.g. what's in their cart).
ALTER TABLE "voice_contacts" ADD COLUMN IF NOT EXISTS "context" TEXT;
ALTER TABLE "voice_calls" ADD COLUMN IF NOT EXISTS "context" TEXT;
