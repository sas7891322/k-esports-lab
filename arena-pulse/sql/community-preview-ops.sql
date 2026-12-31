-- ONLY on isolated preview branch of arena-pulse-community-db.
BEGIN;
CREATE TABLE ap_community.member_roles(
 member_id uuid PRIMARY KEY REFERENCES ap_community.members(id),
 role text NOT NULL CHECK(role IN ('analyst','moderator')),
 display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 40)
);
CREATE TABLE ap_community.match_catalog(
 id text PRIMARY KEY,sport text NOT NULL,home text NOT NULL,away text NOT NULL,
 starts_at timestamptz NOT NULL,finished_at timestamptz,
 CHECK(finished_at IS NULL OR finished_at>=starts_at)
);
INSERT INTO ap_community.match_catalog VALUES
 ('demo-nba-next','NBA','虛構聯賽主隊','虛構聯賽客隊',now()+interval '2 days',NULL),
 ('demo-nba-closed','NBA','虛構已完賽主隊','虛構已完賽客隊',now()-interval '3 days',now()-interval '2 days');
INSERT INTO ap_community.rooms(id,sport,home,away,starts_at,finished_at)
 SELECT id,sport,home,away,starts_at,finished_at FROM ap_community.match_catalog WHERE id='demo-nba-closed';
INSERT INTO ap_community.articles(room_id,author,title,body,access) VALUES
 ('demo-nba-closed','測試分析師','完賽唯讀測試','虛構測試內容','public');
ALTER TABLE ap_community.articles ADD COLUMN author_member_id uuid REFERENCES ap_community.members(id);
ALTER TABLE ap_community.articles ADD UNIQUE(room_id,author_member_id);
CREATE TABLE ap_community.reports(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id bigint NOT NULL REFERENCES ap_community.messages(id),
 reporter_id uuid NOT NULL REFERENCES ap_community.members(id), reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 200),
 created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz, UNIQUE(message_id,reporter_id)
);
CREATE TABLE ap_community.moderation_log(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),moderator_id uuid NOT NULL REFERENCES ap_community.members(id),
 target_id uuid NOT NULL REFERENCES ap_community.members(id),message_id bigint NOT NULL REFERENCES ap_community.messages(id),
 action text NOT NULL CHECK(action IN ('warn','hide','mute','suspend')),reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 200),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION ap_community.preview_publish(p_token text,p_match text,p_title text,p_body text,p_access text)
RETURNS TABLE(room_id text,article_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE actor uuid; author_name text; match_row ap_community.match_catalog%ROWTYPE; result_id uuid;
BEGIN
 SELECT s.member_id,r.display_name INTO actor,author_name FROM ap_community.sessions s
 JOIN ap_community.members m ON m.id=s.member_id JOIN ap_community.member_roles r ON r.member_id=m.id
 WHERE s.token_hash=p_token AND s.expires_at>now() AND NOT m.suspended AND r.role='analyst';
 IF actor IS NULL THEN RETURN; END IF;
 IF p_access NOT IN ('public','locked') OR length(p_title) NOT BETWEEN 1 AND 80 OR length(p_body) NOT BETWEEN 1 AND 2000 THEN RETURN; END IF;
 SELECT * INTO match_row FROM ap_community.match_catalog WHERE id=p_match;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT a.id INTO result_id FROM ap_community.articles a WHERE a.room_id=p_match AND a.author_member_id=actor;
 IF result_id IS NOT NULL THEN RETURN QUERY SELECT p_match,result_id; RETURN; END IF;
 IF match_row.finished_at IS NOT NULL OR match_row.starts_at<=now() THEN RETURN; END IF;
 INSERT INTO ap_community.rooms(id,sport,home,away,starts_at,finished_at)
 VALUES(match_row.id,match_row.sport,match_row.home,match_row.away,match_row.starts_at,match_row.finished_at)
 ON CONFLICT(id) DO NOTHING;
 INSERT INTO ap_community.articles AS a(room_id,author,title,body,access,author_member_id)
 VALUES(p_match,author_name,p_title,p_body,p_access,actor)
 ON CONFLICT ON CONSTRAINT articles_room_id_author_member_id_key DO NOTHING RETURNING a.id INTO result_id;
 IF result_id IS NULL THEN SELECT a.id INTO result_id FROM ap_community.articles a WHERE a.room_id=p_match AND a.author_member_id=actor; END IF;
 IF result_id IS NOT NULL THEN RETURN QUERY SELECT p_match,result_id; END IF;
END; $$;
CREATE FUNCTION ap_community.preview_moderate(p_token text,p_message bigint,p_action text,p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,ap_community AS $$
DECLARE actor uuid; target uuid;
BEGIN
 SELECT s.member_id INTO actor FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id
 JOIN ap_community.member_roles r ON r.member_id=m.id WHERE s.token_hash=p_token AND s.expires_at>now() AND NOT m.suspended AND r.role='moderator';
 IF actor IS NULL OR p_action NOT IN ('warn','hide','mute','suspend') OR length(p_reason) NOT BETWEEN 1 AND 200 THEN RETURN false; END IF;
 SELECT member_id INTO target FROM ap_community.messages WHERE id=p_message;
 IF target IS NULL OR target=actor OR EXISTS(SELECT 1 FROM ap_community.member_roles WHERE member_id=target AND role='moderator') THEN RETURN false; END IF;
 IF p_action='hide' THEN UPDATE ap_community.messages SET hidden_at=COALESCE(hidden_at,now()) WHERE id=p_message;
 ELSIF p_action='mute' THEN UPDATE ap_community.members SET muted_until=GREATEST(COALESCE(muted_until,now()),now()+interval '1 hour') WHERE id=target;
 ELSIF p_action='suspend' THEN UPDATE ap_community.members SET suspended=true WHERE id=target; DELETE FROM ap_community.sessions WHERE member_id=target;
 END IF;
 INSERT INTO ap_community.moderation_log(moderator_id,target_id,message_id,action,reason) VALUES(actor,target,p_message,p_action,p_reason);
 UPDATE ap_community.reports SET resolved_at=COALESCE(resolved_at,now()) WHERE message_id=p_message;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION ap_community.preview_publish(text,text,text,text,text),ap_community.preview_moderate(text,bigint,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ap_community.preview_publish(text,text,text,text,text),ap_community.preview_moderate(text,bigint,text,text) TO ap_community_preview;
GRANT SELECT ON ap_community.member_roles,ap_community.match_catalog,ap_community.moderation_log TO ap_community_preview;
GRANT SELECT,INSERT ON ap_community.reports TO ap_community_preview;
COMMIT;
