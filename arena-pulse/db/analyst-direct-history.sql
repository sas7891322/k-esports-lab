-- ONLY the existing independent arena-pulse-analyst-preview database.
-- No new login, table grants, scheduler, or changes to earlier migrations.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.ap_analyst_direct_settlements (
 publication_id uuid NOT NULL REFERENCES public.ap_analyst_direct_publications(id),
 sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 10000),
 request_sha text NOT NULL CHECK(request_sha ~ '^[a-f0-9]{64}$'),
 result_source text NOT NULL CHECK(result_source IN ('nba-reviewed-archive','football-official-review')),
 result_revision text NOT NULL CHECK(char_length(result_revision) BETWEEN 1 AND 1000),
 observed_at text NOT NULL CHECK(char_length(observed_at) BETWEEN 10 AND 30),
 final_score jsonb NOT NULL CHECK(jsonb_typeof(final_score)='array' AND jsonb_array_length(final_score)=2),
 outcomes jsonb NOT NULL CHECK(jsonb_typeof(outcomes)='array' AND jsonb_array_length(outcomes)<=5),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 recorded_by text NOT NULL REFERENCES public.ap_analyst_members(user_id),
 PRIMARY KEY(publication_id,sequence),
 UNIQUE(publication_id,result_revision)
);
ALTER TABLE public.ap_analyst_direct_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ap_analyst_direct_settlements FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
CREATE INDEX ap_direct_history_order ON public.ap_analyst_direct_publications(published_at DESC,id DESC);
-- 100 results + one lookahead. Precise microsecond UTC keyset avoids skipped
-- rows at equal millisecond timestamps. Hidden article text is redacted before
-- crossing the DB boundary; original directions are retained only for scoring.
CREATE FUNCTION public.ap_direct_history_page(p_as_of timestamptz,p_before_at timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,analyst_id text,sport text,draft jsonb,match_snapshot jsonb,published_at timestamptz,request_sha text,hidden boolean,cursor_at text,ledger jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_as_of IS NULL OR p_as_of>clock_timestamp()+interval '1 minute'
 OR ((p_before_at IS NULL)<>(p_before_id IS NULL)) OR p_before_at>p_as_of THEN
  RAISE EXCEPTION 'DIRECT_HISTORY_CURSOR' USING ERRCODE='22023';
 END IF;
 RETURN QUERY
 SELECT p.id,p.analyst_id,p.sport,
   CASE WHEN h.publication_id IS NULL THEN p.request->'payload'->'draft'
    ELSE ((p.request->'payload'->'draft') - 'title' - 'summary' - 'body') ||
     jsonb_build_object('title','已下架','summary','原始績效保留','body','內容不公開') END,
   p.match_snapshot,p.published_at,p.request_sha,h.publication_id IS NOT NULL,
   to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   CASE WHEN s.sequence IS NULL THEN NULL ELSE jsonb_build_object(
    'sequence',s.sequence,'requestSha',s.request_sha,'source',s.result_source,
    'revision',s.result_revision,'observedAt',s.observed_at,'finalScore',s.final_score,
    'outcomes',s.outcomes,'recordedAt',to_char(s.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) END
 FROM public.ap_analyst_direct_publications p
 LEFT JOIN public.ap_analyst_direct_moderation h ON h.publication_id=p.id
 LEFT JOIN LATERAL (SELECT a.* FROM public.ap_analyst_direct_settlements a WHERE a.publication_id=p.id AND a.recorded_at<=p_as_of ORDER BY a.sequence DESC LIMIT 1) s ON TRUE
 WHERE p.published_at<=p_as_of AND (p_before_at IS NULL OR (p.published_at,p.id)<(p_before_at,p_before_id))
 ORDER BY p.published_at DESC,p.id DESC LIMIT 101;
END $$;

-- Compute independently against the immutable source rules. The trusted backend
-- supplies only facts from reviewed archives (never a browser-supplied score).
CREATE FUNCTION public.ap_direct_record_settlements(p_actor text,p_items jsonb)
RETURNS TABLE(publication_id uuid,sequence integer,recorded boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item jsonb; p public.ap_analyst_direct_publications%ROWTYPE; prior public.ap_analyst_direct_settlements%ROWTYPE;
 pid uuid; reqsha text; src text; rev text; obs text; expected integer; score jsonb; os jsonb; calculated jsonb; rv jsonb;
 h integer; a integer; d jsonb; rule jsonb; n numeric; selected integer; opponent integer; outcome text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.ap_analyst_members m JOIN public.ap_analyst_account_managers g ON g.user_id=m.user_id WHERE m.user_id=p_actor AND m.active AND m.role='admin') THEN
  RAISE EXCEPTION 'DIRECT_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(DISTINCT e->>'publicationId') FROM jsonb_array_elements(p_items) e)<>jsonb_array_length(p_items) THEN
  RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
 END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'publicationId' LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR (SELECT count(*) FROM jsonb_object_keys(item))<>8
   OR NOT (item ?& ARRAY['publicationId','requestSha','expectedSequence','source','revision','observedAt','finalScore','outcomes'])
   OR (item->>'expectedSequence') !~ '^[0-9]{1,5}$' THEN
   RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
  END IF;
  pid:=(item->>'publicationId')::uuid; reqsha:=item->>'requestSha'; src:=item->>'source'; rev:=item->>'revision'; obs:=item->>'observedAt'; expected:=(item->>'expectedSequence')::integer; score:=item->'finalScore'; os:=item->'outcomes';
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(pid::text,731));
  SELECT x.* INTO p FROM public.ap_analyst_direct_publications x WHERE x.id=pid;
  IF NOT FOUND OR reqsha IS DISTINCT FROM p.request_sha OR p.analyst_id ~ '^(ap-)?qa(-|$)' OR p.match_start_at>=clock_timestamp() THEN
   RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(score) IS DISTINCT FROM 'array' OR jsonb_array_length(score)<>2
   OR (score->>0) !~ '^[0-9]{1,3}$' OR (score->>1) !~ '^[0-9]{1,3}$'
   OR jsonb_typeof(score->0) IS DISTINCT FROM 'number' OR jsonb_typeof(score->1) IS DISTINCT FROM 'number'
   OR jsonb_typeof(os) IS DISTINCT FROM 'array' OR rev IS NULL OR char_length(rev)>1000 THEN
   RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
  END IF;
  h:=(score->>0)::integer; a:=(score->>1)::integer; rv:=rev::jsonb; d:=p.request->'payload'->'draft';
  IF jsonb_typeof(rv) IS DISTINCT FROM 'array' OR rv->>0 IS DISTINCT FROM p.match_id
   OR (rv->>3)::timestamptz IS DISTINCT FROM p.match_start_at
   OR rv->4 IS DISTINCT FROM score->0 OR rv->5 IS DISTINCT FROM score->1 THEN
   RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
  END IF;
  calculated:='[]'::jsonb;
  IF p.sport='NBA' THEN
   IF src IS DISTINCT FROM 'nba-reviewed-archive' OR jsonb_array_length(rv)<>6 OR h=a OR greatest(h,a)>500
    OR obs IS NULL OR obs !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'
    OR obs::timestamptz<=p.match_start_at OR obs::timestamptz>clock_timestamp() THEN
    RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
   END IF;
   FOR rule IN SELECT value FROM jsonb_array_elements(d->'directions') LOOP
    selected:=CASE WHEN rule->>'side'='home' THEN h ELSE a END; opponent:=CASE WHEN rule->>'side'='home' THEN a ELSE h END;
    CASE rule->>'market'
     WHEN 'winner' THEN outcome:=CASE WHEN selected>opponent THEN 'hit' ELSE 'miss' END;
     WHEN 'spread' THEN n:=selected-opponent+(rule->>'line')::numeric; outcome:=CASE WHEN n>0 THEN 'hit' WHEN n<0 THEN 'miss' ELSE 'push' END;
     WHEN 'total' THEN n:=(h+a-(rule->>'line')::numeric)*CASE WHEN rule->>'direction'='over' THEN 1 ELSE -1 END; outcome:=CASE WHEN n>0 THEN 'hit' WHEN n<0 THEN 'miss' ELSE 'push' END;
     WHEN 'team_total' THEN n:=(selected-(rule->>'line')::numeric)*CASE WHEN rule->>'direction'='over' THEN 1 ELSE -1 END; outcome:=CASE WHEN n>0 THEN 'hit' WHEN n<0 THEN 'miss' ELSE 'push' END;
     WHEN 'margin' THEN outcome:=CASE WHEN selected-opponent BETWEEN (rule->>'min')::integer AND (rule->>'max')::integer THEN 'hit' ELSE 'miss' END;
     ELSE RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
    END CASE;
    calculated:=calculated||jsonb_build_array(outcome);
   END LOOP;
  ELSIF p.sport='football' THEN
   IF src IS DISTINCT FROM 'football-official-review' OR jsonb_array_length(rv)<>7 OR greatest(h,a)>99 OR obs IS NULL
    OR obs !~ '^\d{4}-\d{2}-\d{2}$' OR obs IS DISTINCT FROM rv->>6
    OR obs::date>(clock_timestamp() AT TIME ZONE 'Asia/Taipei')::date
    OR obs::date<(p.match_start_at AT TIME ZONE 'Asia/Taipei')::date-1 THEN
    RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
   END IF;
   calculated:=jsonb_build_array(CASE WHEN d->>'direction'=CASE WHEN h=a THEN 'draw' WHEN h>a THEN 'home' ELSE 'away' END THEN 'hit' ELSE 'miss' END);
  ELSE RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023';
  END IF;
  IF calculated IS DISTINCT FROM os THEN RAISE EXCEPTION 'DIRECT_SETTLEMENT_INVALID' USING ERRCODE='22023'; END IF;
  SELECT s.* INTO prior FROM public.ap_analyst_direct_settlements s WHERE s.publication_id=pid ORDER BY s.sequence DESC LIMIT 1;
  IF FOUND THEN
   IF score=prior.final_score AND os=prior.outcomes AND src=prior.result_source THEN
    RETURN QUERY SELECT pid,prior.sequence,false; CONTINUE;
   END IF;
   IF expected<>prior.sequence OR src IS DISTINCT FROM prior.result_source OR obs<=prior.observed_at
    OR (prior.result_revision::jsonb)->0 IS DISTINCT FROM rv->0 OR (prior.result_revision::jsonb)->1 IS DISTINCT FROM rv->1 OR (prior.result_revision::jsonb)->2 IS DISTINCT FROM rv->2 OR (prior.result_revision::jsonb)->3 IS DISTINCT FROM rv->3
    OR EXISTS(SELECT 1 FROM public.ap_analyst_direct_settlements s WHERE s.publication_id=pid AND s.result_revision=rev) THEN
    RAISE EXCEPTION 'DIRECT_SETTLEMENT_STALE' USING ERRCODE='40001';
   END IF;
  ELSIF expected<>0 THEN RAISE EXCEPTION 'DIRECT_SETTLEMENT_STALE' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.ap_analyst_direct_settlements(publication_id,sequence,request_sha,result_source,result_revision,observed_at,final_score,outcomes,recorded_by)
   VALUES(pid,expected+1,reqsha,src,rev,obs,score,os,p_actor);
  RETURN QUERY SELECT pid,expected+1,true;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.ap_direct_history_page(timestamptz,timestamptz,uuid),public.ap_direct_record_settlements(text,jsonb) FROM PUBLIC,authenticated,anonymous,ap_direct_gateway;
GRANT EXECUTE ON FUNCTION public.ap_direct_history_page(timestamptz,timestamptz,uuid),public.ap_direct_record_settlements(text,jsonb) TO ap_direct_gateway;
COMMIT;
