-- Member 2 identity, uploaded-document metadata and immutable pathway progress.
-- Apply with the application's PostgreSQL connection after backing up the DB.
-- All uploaded bytes remain in private file storage; only opaque keys are stored here.
CREATE TABLE IF NOT EXISTS citizen_credentials (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(512) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_citizen_credentials_user_id ON citizen_credentials(user_id);
CREATE INDEX IF NOT EXISTS ix_citizen_credentials_email ON citizen_credentials(email);

CREATE TABLE IF NOT EXISTS citizen_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_citizen_sessions_user_id ON citizen_sessions(user_id);
CREATE INDEX IF NOT EXISTS ix_citizen_sessions_token_hash ON citizen_sessions(token_hash);
CREATE INDEX IF NOT EXISTS ix_citizen_sessions_expires_at ON citizen_sessions(expires_at);

CREATE TABLE IF NOT EXISTS citizen_documents (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id VARCHAR(120) NOT NULL,
  document_type VARCHAR(120) NOT NULL,
  storage_key VARCHAR(255) NOT NULL UNIQUE,
  validation_status VARCHAR(40) NOT NULL,
  validation_json JSON NOT NULL DEFAULT '{}'::json,
  trust_json JSON NOT NULL DEFAULT '{}'::json,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_citizen_documents_user_id ON citizen_documents(user_id);
CREATE INDEX IF NOT EXISTS ix_citizen_documents_scheme_id ON citizen_documents(scheme_id);

CREATE TABLE IF NOT EXISTS application_pathway_versions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id VARCHAR(120) NOT NULL,
  version VARCHAR(64) NOT NULL,
  steps_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_pathway_owner_scheme_version UNIQUE(user_id, scheme_id, version),
  CONSTRAINT uq_pathway_version_owner_scheme UNIQUE(id, user_id, scheme_id)
);
CREATE INDEX IF NOT EXISTS ix_application_pathway_versions_user_id ON application_pathway_versions(user_id);
CREATE INDEX IF NOT EXISTS ix_application_pathway_versions_scheme_id ON application_pathway_versions(scheme_id);

CREATE TABLE IF NOT EXISTS application_step_progress (
  id SERIAL PRIMARY KEY,
  pathway_version_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id VARCHAR(120) NOT NULL,
  step_id VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','completed','blocked')),
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  CONSTRAINT uq_pathway_step_progress UNIQUE(pathway_version_id, step_id),
  CONSTRAINT fk_progress_owned_pathway_version FOREIGN KEY(pathway_version_id, user_id, scheme_id)
    REFERENCES application_pathway_versions(id, user_id, scheme_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_application_step_progress_pathway_version_id ON application_step_progress(pathway_version_id);
CREATE INDEX IF NOT EXISTS ix_application_step_progress_user_id ON application_step_progress(user_id);
CREATE INDEX IF NOT EXISTS ix_application_step_progress_scheme_id ON application_step_progress(scheme_id);
