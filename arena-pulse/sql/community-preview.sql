-- Run ONLY on a separately verified isolated Neon development branch.
-- Do not run against KEL payment DB or the shared analyst production branch.
-- Role ap_community_preview is provisioned separately. No payment tables touched.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ap_community;
REVOKE ALL ON SCHEMA ap_community FROM PUBLIC;
CREATE TABLE ap_community.members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text UNIQUE NOT NULL CHECK(username ~ '^[a-z0-9_]{3,24}$'),
 password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), suspended boolean NOT NULL DEFAULT false,
 muted_until timestamptz, CHECK(length(password_hash)=161)
);
CREATE TABLE ap_community.sessions (
 token_hash text PRIMARY KEY CHECK(length(token_hash)=64), member_id uuid NOT NULL REFERENCES ap_community.members(id),
 expires_at timestamptz NOT NULL
);
CREATE TABLE ap_community.rooms (
 id text PRIMARY KEY, sport text NOT NULL, home text NOT NULL, away text NOT NULL, starts_at timestamptz NOT NULL,
 finished_at timestamptz, preview_fixture boolean NOT NULL DEFAULT true
);
CREATE TABLE ap_community.articles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), room_id text NOT NULL REFERENCES ap_community.rooms(id), author text NOT NULL,
 title text NOT NULL, body text NOT NULL, access text NOT NULL CHECK(access IN ('public','locked')),
 published_at timestamptz NOT NULL DEFAULT now(), preview_fixture boolean NOT NULL DEFAULT true
);
CREATE TABLE ap_community.messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, room_id text NOT NULL REFERENCES ap_community.rooms(id),
 member_id uuid NOT NULL REFERENCES ap_community.members(id), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 400),
 created_at timestamptz NOT NULL DEFAULT now(), hidden_at timestamptz
);
CREATE INDEX ON ap_community.messages(room_id,id DESC);
CREATE TABLE ap_community.grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES ap_community.members(id),
 kind text NOT NULL CHECK(kind IN ('subscription','article')), article_id uuid REFERENCES ap_community.articles(id),
 starts_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
 source text NOT NULL CHECK(source='preview_fixture'), CHECK(expires_at>starts_at),
 CHECK((kind='article')=(article_id IS NOT NULL))
);
CREATE INDEX ON ap_community.grants(member_id,expires_at);
CREATE TABLE ap_community.rate_limits (key text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL);
-- Only isolated community fixture data. Explicit grants keep payment and analyst schemas out of scope.
GRANT USAGE ON SCHEMA ap_community TO ap_community_preview;
GRANT SELECT ON ap_community.rooms,ap_community.articles TO ap_community_preview;
GRANT SELECT,INSERT ON ap_community.members TO ap_community_preview;
GRANT SELECT,INSERT,DELETE ON ap_community.sessions TO ap_community_preview;
GRANT SELECT,INSERT ON ap_community.messages,ap_community.grants TO ap_community_preview;
GRANT SELECT,INSERT,UPDATE ON ap_community.rate_limits TO ap_community_preview;
GRANT USAGE ON SEQUENCE ap_community.messages_id_seq TO ap_community_preview;
-- Preview-only fixtures. Not real predictions or transactions.
INSERT INTO ap_community.rooms(id,sport,home,away,starts_at) VALUES('demo-nba','NBA','測試主隊','測試客隊',now()+interval '1 day');
INSERT INTO ap_community.articles(room_id,author,title,body,access) VALUES
('demo-nba','測試分析師 A','測試賽前分析','這是虛構測試內容 A，不是實際賽事推薦。','locked'),
('demo-nba','測試分析師 B','測試賽前分析','這是虛構測試內容 B。','locked'),
('demo-nba','測試分析師 C','公開測試分析','這是虛構測試內容 C。','public'),
('demo-nba','測試分析師 D','測試賽前分析','這是虛構測試內容 D。','locked');
COMMIT;
