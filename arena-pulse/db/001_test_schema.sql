-- DESIGN ONLY: PostgreSQL isolated test schema. Not applied to remote database.
-- Must run only against an independently verified, disposable test database.
BEGIN;
CREATE SCHEMA IF NOT EXISTS arena_test;
CREATE TABLE arena_test.sources (
  id text PRIMARY KEY,
  license_state text NOT NULL CHECK (license_state IN ('demo-only','pending','restricted','approved')),
  enabled boolean NOT NULL DEFAULT false,
  CHECK (NOT enabled OR license_state IN ('demo-only','approved'))
);
CREATE TABLE arena_test.matches (
  source_id text NOT NULL REFERENCES arena_test.sources(id),
  external_id text NOT NULL,
  sport text NOT NULL,
  league text NOT NULL,
  home_id text NOT NULL,
  away_id text NOT NULL,
  home_name text NOT NULL,
  away_name text NOT NULL,
  starts_at timestamptz NOT NULL,
  source_updated_at timestamptz NOT NULL,
  status text NOT NULL CHECK(status IN ('scheduled','live','final','postponed','cancelled','delayed','suspended','abandoned','unknown')),
  home_score integer CHECK(home_score >= 0),
  away_score integer CHECK(away_score >= 0),
  is_demo boolean NOT NULL DEFAULT true CHECK(is_demo),
  stage text NOT NULL,
  PRIMARY KEY(source_id,external_id),
  CHECK(home_id <> away_id),
  CHECK(status <> 'scheduled' OR (home_score IS NULL AND away_score IS NULL)),
  CHECK(status <> 'final' OR (home_score IS NOT NULL AND away_score IS NOT NULL)),
  CHECK((sport='basketball' AND league='NBA') OR (sport='baseball' AND league IN ('MLB','CPBL')) OR (sport='football' AND league IN ('英超','西甲','德甲','義甲','法甲')) OR (sport='lol' AND league IN ('LCK','LPL','LEC','LCS','LCP','PCS','國際賽')))
);
CREATE INDEX matches_start ON arena_test.matches(sport,league,starts_at);
CREATE TABLE arena_test.sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id text NOT NULL REFERENCES arena_test.sources(id),
  taipei_day date NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  outcome text NOT NULL CHECK(outcome IN ('running','success','failed')),
  safe_error_code text,
  item_count integer CHECK(item_count >= 0)
);
INSERT INTO arena_test.sources(id,license_state,enabled) VALUES
('demo','demo-only',true),('bdl-nba','pending',false),('bdl-mlb','pending',false),('cpbl','pending',false),('football-data','pending',false),('grid','restricted',false);
COMMIT;
