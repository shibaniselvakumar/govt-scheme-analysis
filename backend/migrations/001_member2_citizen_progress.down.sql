-- Reverses 001_member2_citizen_progress.up.sql. This permanently removes
-- authentication sessions, document metadata and saved pathway progress.
DROP TABLE IF EXISTS application_step_progress;
DROP TABLE IF EXISTS application_pathway_versions;
DROP TABLE IF EXISTS citizen_documents;
DROP TABLE IF EXISTS citizen_sessions;
DROP TABLE IF EXISTS citizen_credentials;
