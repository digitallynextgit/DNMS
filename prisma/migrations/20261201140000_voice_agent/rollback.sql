-- Undo 20261201140000_voice_agent (drops every voice agent setting, script, contact and call log).
DROP TABLE IF EXISTS "voice_calls";
DROP TABLE IF EXISTS "voice_contacts";
DROP TABLE IF EXISTS "voice_scripts";
DROP TABLE IF EXISTS "project_voice_agents";
DROP TYPE IF EXISTS "VoiceCallStatus";
DROP TYPE IF EXISTS "VoiceCallMode";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201140000_voice_agent';
