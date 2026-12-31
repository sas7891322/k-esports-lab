#!/usr/bin/env python3
"""Trixcity/Liquipedia CC BY-SA 3.0 factual fixtures and result snapshot.
Three bounded public GETs per run, no authentication, no statistics/odds scraping.
The adapted data file (not other site code) uses the same CC BY-SA 3.0 license.
"""
import argparse, datetime as dt, email.utils, json, pathlib, re, subprocess, tempfile, urllib.parse
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'public/lol-series-data.mjs'
TZ=dt.timezone(dt.timedelta(hours=8))
URLS={k:f'https://trixcity.lol/api/matches/{k}.json' for k in ('upcoming','results')}
URLS['catalog']='https://trixcity.lol/api/leagues.json'
LEAGUES={x:x for x in ('LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL','MSI','EWC')}
LEAGUES.update({'WORLDS':'Worlds','WORLD CHAMPIONSHIP':'Worlds','FIRST STAND':'First Stand','FST':'First Stand','DCUP':'德瑪西亞盃','KESPA CUP':'KeSPA Cup'})
def iso_now(): return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
def read_feed(path,kind='matches'):
    data=json.loads(path.read_bytes())
    if not isinstance(data,dict) or not isinstance(data.get(kind),list) or len(data[kind])>2500 or any(not isinstance(x,dict) for x in data[kind]):
        raise ValueError('invalid '+kind+' response')
    return data[kind]
def read_catalog(rows):
    out={}
    for row in rows:
        raw=row.get('league');event=row.get('event');name=row.get('name');url=row.get('url')
        if not isinstance(raw,str) or not re.fullmatch(r'[A-Z0-9 _-]{1,40}',raw) or not isinstance(event,str) or not re.fullmatch(r'[a-z0-9-]{1,140}',event) or not isinstance(name,str) or not 1<=len(name)<=160 or any(ord(c)<32 for c in name) or url!='https://trixcity.lol/event/'+event:
            raise ValueError('invalid catalog row')
        if (raw,event) in out:raise ValueError('duplicate catalog entry')
        out[(raw,event)]={'code':raw,'league':LEAGUES.get(raw),'event':event,'name':name,'sourceUrl':url}
    return [out[k] for k in sorted(out)]

def fetch(kind):
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/'feed.json'; h=pathlib.Path(tmp)/'headers'
        subprocess.run(['curl','--fail','--silent','--show-error','--max-time','25','--max-filesize','4000000','--proto','=https','--dump-header',str(h),'--output',str(p),URLS[kind]],check=True)
        source_stamp=None
        for line in h.read_text(errors='replace').splitlines():
            if line.lower().startswith('last-modified:'):
                try: source_stamp=email.utils.parsedate_to_datetime(line.split(':',1)[1].strip()).astimezone(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
                except (ValueError,TypeError): pass
        rows=read_feed(p,'leagues' if kind=='catalog' else 'matches')
        # An empty publication can be a source outage or off-season. Without
        # explicit withdrawal evidence it must not invalidate saved matches.
        if kind!='catalog' and not rows:raise ValueError('empty match publication')
        return rows, source_stamp
def team(s):
    if not isinstance(s,str) or not 1<=len(s.strip())<=120 or any(ord(c)<32 for c in s): raise ValueError('bad team')
    return s.strip()
def base(row,kind):
    league=LEAGUES.get(str(row.get('league','')).upper())
    if not league:return None
    a,b=team(row.get('team_a')),team(row.get('team_b'))
    if a.casefold()==b.casefold():raise ValueError('identical teams')
    url=row.get('url',''); parsed=urllib.parse.urlsplit(url)
    if parsed.scheme!='https' or parsed.netloc!='trixcity.lol' or parsed.query:raise ValueError('invalid source link')
    if kind=='upcoming':
        match=re.fullmatch(r'm(\d{1,12})',parsed.fragment)
        if not re.fullmatch(r'/event/[a-z0-9-]+',parsed.path) or not match:raise ValueError('unexpected upcoming identity')
    else:
        match=re.fullmatch(r'/match/(\d{1,12})-[a-z0-9.-]+-(\d{4}-\d{2}-\d{2})',parsed.path)
        if not match or parsed.fragment:raise ValueError('unexpected result identity')
    return {'id':'trix:'+match[1],'league':league,'a':a,'b':b,'sourceUrl':url},match
def scheduled(row):
    pair=base(row,'upcoming')
    if not pair:return None
    rec,_=pair
    when=row.get('datetime_utc')
    if not isinstance(when,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z',when):raise ValueError('missing UTC date')
    when=dt.datetime.fromisoformat(when.replace('Z','+00:00'))
    local=when.astimezone(TZ)
    best=row.get('best_of')
    if type(best) is not int or best not in (1,3,5,7):raise ValueError('invalid format')
    rec.update(startUtc=when.isoformat(timespec='seconds').replace('+00:00','Z'),date=local.date().isoformat(),time=local.strftime('%H:%M'),sourceDate=None,bestOf=best,status='scheduled',aScore=None,bScore=None,currentGame=None)
    return rec
def result(row,old,checked):
    pair=base(row,'results')
    if not pair:return None
    rec,match=pair; src_date=dt.date.fromisoformat(match[2]).isoformat()
    if type(row.get('live')) is not bool:raise ValueError('missing live flag')
    live=row['live']; score=row.get('score'); a=b=None
    if isinstance(score,str) and re.fullmatch(r'[0-4]\s*-\s*[0-4]',score):
        a,b=map(int,score.split('-'))
    elif not live: raise ValueError('invalid final score')
    old=old.get(rec['id'])
    # Stable numeric source identity, require matching league and both squads; reverse order supported.
    if old and (old['league']!=rec['league'] or {old['a'].casefold(),old['b'].casefold()}!={rec['a'].casefold(),rec['b'].casefold()}):
        raise ValueError('source identity changed')
    if old and old['a'].casefold()!=rec['a'].casefold():
        rec['a'],rec['b']=old['a'],old['b'];a,b=b,a
    best=old.get('bestOf') if old else None
    known=bool(old and old.get('startUtc'))
    valid_final=not live and a is not None and a!=b and max(a,b)<=4 and (best is None or max(a,b)==best//2+1)
    if live and a is not None and best is not None and max(a,b)>=best//2+1:
        # A provider's live flag with a clinched score is not a confirmed final.
        status='unknown'
    else:status='live' if live else 'final' if valid_final else 'unknown'
    if status=='unknown':a=b=None
    rec.update(startUtc=old.get('startUtc') if known else None,date=old.get('date') if known else None,time=old.get('time') if known else None,sourceDate=src_date,bestOf=best,status=status,aScore=a,bScore=b,currentGame=None)
    if status=='live':
        # Observed at our poll, never an actual in-game clock. Retain age if the live score is unchanged.
        same=old and old.get('status')=='live' and (a,b)==(old.get('aScore'),old.get('bScore'))
        rec['liveObservedAt']=(old.get('liveObservedAt') or checked) if same else checked
    if old and old.get('status')=='final':
        if status!='final':return old
        old_score=(old['aScore'],old['bScore'])
        if old_score!=(a,b):
            rec['previousScore']=list(old_score)
            rec['scoreRevisions']=[*old.get('scoreRevisions',[]),{'score':list(old_score),'correctedAt':checked}]
        else:
            for key in ('previousScore','scoreRevisions'):
                if key in old:rec[key]=old[key]
    if old:
        for key in ('previousStartUtc','firstFinalObservedAt'):
            if key in old:rec[key]=old[key]
    if status=='final' and 'firstFinalObservedAt' not in rec:rec['firstFinalObservedAt']=checked
    return rec
def source_stamp(value):
    if not isinstance(value,str):return None
    try:
        t=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        return t.astimezone(dt.timezone.utc) if t.tzinfo else None
    except (ValueError,TypeError):return None
def publication_available(stamp,prior,checked):
    current=source_stamp(stamp);old=source_stamp(prior);now=source_stamp(checked)
    if not current:return False
    return bool(now and current<=now+dt.timedelta(minutes=1) and (not old or current>=old))
def score_floor(g):
    if not g or g.get('status')=='final':return None
    current=[g.get('aScore'),g.get('bScore')] if g.get('status')=='live' else None
    saved=g.get('lastLiveScore')
    valid=lambda x:isinstance(x,list) and len(x)==2 and all(type(n) is int and 0<=n<=4 for n in x)
    return current if valid(current) else saved if valid(saved) else None
def build(feed_up,feed_result,previous,checked,stamps,catalog=None,availability=(True,True)):
    # Production feeds must carry a valid source publication date. Existing unversioned
    # offline fixtures may still exercise the transition logic without an HTTP clock.
    old_stamps=[previous.get('sourceUpcomingModified'),previous.get('sourceResultsModified')]
    availability=tuple(bool(available and (publication_available(stamps[i],old_stamps[i],checked) if stamps[i] is not None or old_stamps[i] else True)) for i,available in enumerate(availability))
    newer=tuple(bool(availability[i] and (not source_stamp(old_stamps[i]) or source_stamp(stamps[i])>source_stamp(old_stamps[i]))) for i in range(2))
    if not availability[0]:feed_up=[]
    if not availability[1]:feed_result=[]
    if not any(availability):raise ValueError('both match feeds unavailable; retain existing snapshot')
    today=dt.datetime.fromisoformat(checked.replace('Z','+00:00')).astimezone(TZ).date().isoformat()
    previous_by_id={g['id']:dict(g) for g in [*previous.get('archivedFinals',[]),*previous.get('matches',[])]}
    for g in previous_by_id.values():
        if g['status']=='live' and not g.get('sourcePublishedAt') and old_stamps[1]:g['sourcePublishedAt']=old_stamps[1]
        if g['status']=='final' and 'firstFinalObservedAt' not in g and previous.get('checkedAt'):
            g['firstFinalObservedAt']=previous['checkedAt']
    new={}; bad=0; unknown=0; quarantined=set(); anonymous=False; source_counts={}
    def extract_id(row,kind):
        # Identify a bad record only through the validated provider URL format, never by fuzzy team matching.
        url=row.get('url','')
        if not isinstance(url,str):return None
        pattern=r'https://trixcity\.lol/event/[a-z0-9-]+#m(\d{1,12})' if kind=='upcoming' else r'https://trixcity\.lol/match/(\d{1,12})-[a-z0-9.-]+-\d{4}-\d{2}-\d{2}'
        m=re.fullmatch(pattern,url)
        return 'trix:'+m[1] if m else None
    def quarantine(row,kind):
        nonlocal bad,anonymous
        bad+=1
        key=extract_id(row,kind)
        if key:quarantined.add(key)
        else:anonymous=True
    seen=set()
    for row in feed_up:
        try:
            g=scheduled(row)
            if not g:
                unknown+=1
                key=extract_id(row,'upcoming')
                if key in previous_by_id:quarantine(row,'upcoming')
                continue
            key=g['id']
            if key in seen:raise ValueError('duplicate source identity')
            seen.add(key)
            old=previous_by_id.get(key)
            if old and (old['league']!=g['league'] or {old['a'].casefold(),old['b'].casefold()}!={g['a'].casefold(),g['b'].casefold()}):raise ValueError('source identity changed')
            if old and old['status']=='final':new[key]=old;continue
            # Upcoming snapshots are not evidence that a previously observed
            # live series has restarted. Let the result feed reconcile it below.
            if old and (old['status']=='live' or old.get('lastLiveObservedAt') or isinstance(old.get('lastLiveScore'),list)):continue
            if old and old['a'].casefold()!=g['a'].casefold():g['a'],g['b']=old['a'],old['b']
            if old and old.get('startUtc') and old['startUtc']!=g['startUtc']:g['previousStartUtc']=old['startUtc']
            elif old and old.get('previousStartUtc'):g['previousStartUtc']=old['previousStartUtc']
            if g['startUtc']<=checked:g['status']='unknown'
            new[key]=g
        except (ValueError,TypeError,AttributeError,KeyError):quarantine(row,'upcoming')
    seen_results=set()
    for row in feed_result:
        try:
            # A previous final outranks any same-run fixture, including a malformed upstream reversal.
            lookup={**previous_by_id,**new}
            key=extract_id(row,'results')
            prev=previous_by_id.get(key);fixture=new.get(key)
            if prev and prev['status']=='live' and fixture and fixture['status']!='final':
                lookup[key]={**fixture,**{f:prev.get(f) for f in ('status','aScore','bScore','liveObservedAt')}}
            g=result(row,lookup,checked)
            floor=score_floor(prev)
            if floor and g and g['status'] in ('live','final'):
                if any(type(g.get(f)) is not int or g[f]<n for f,n in zip(('aScore','bScore'),floor)):raise ValueError('result below last observed wins')
            if prev and g and prev['status']=='final' and g['status']=='final' and old_stamps[1] and source_stamp(stamps[1])==source_stamp(old_stamps[1]) and (prev['aScore'],prev['bScore'])!=(g['aScore'],g['bScore']):
                raise ValueError('conflicting score in same publication')
            if g and g['status']=='live' and stamps[1]:g['sourcePublishedAt']=stamps[1]
            if not g:
                unknown+=1
                key=extract_id(row,'results')
                if key in previous_by_id:quarantine(row,'results')
                continue
            key=g['id']
            if key in seen_results:raise ValueError('duplicate result identity')
            seen_results.add(key)
            # Carry a previous observation if a conflicting live flag or unknown result replaced it.
            old=previous_by_id.get(key)
            if old and g['status']=='unknown':
                if old['status']=='live':
                    g['lastLiveScore']=[old.get('aScore'),old.get('bScore')]
                    g['lastLiveObservedAt']=old.get('liveObservedAt') or previous.get('checkedAt')
                elif 'lastLiveScore' in old:
                    for f in ('lastLiveScore','lastLiveObservedAt'):g[f]=old.get(f)
            new[key]=g
        except (ValueError,TypeError,AttributeError,KeyError):quarantine(row,'results')
    # Isolate any bad/duplicate ID; never publish partial facts for that identity.
    for key in quarantined:
        new.pop(key,None)
    # A valid upcoming row for a previously live series is safe to retain,
    # but cannot by itself establish a new status or a result disappearance.
    has_prior_live_fixture=any(key in previous_by_id and key not in quarantined and (previous_by_id[key]['status']=='live' or previous_by_id[key].get('lastLiveObservedAt') or isinstance(previous_by_id[key].get('lastLiveScore'),list)) for key in seen)
    if not new and (previous_by_id or bad) and not has_prior_live_fixture:raise ValueError('empty/invalid upstream snapshot: retain existing data')
    # Count good observations before carrying old data forward. Catalog is an inventory, not a fixture count.
    for g in new.values():
        c=source_counts.setdefault(g['league'],{'scheduled':0,'live':0,'final':0,'unknown':0})
        c[g['status']]+=1
    for key,g in previous_by_id.items():
        if key in new:continue
        # Only newer complete publications can withdraw an upcoming match.
        # A live disappearance can be established by a newer clean results
        # publication even when the unrelated upcoming endpoint fails.
        has_supported_result=bool(seen_results-quarantined)
        missing_confirmed=(newer[1] and bad==0 and has_supported_result) if g['status']=='live' and old_stamps[1] else (all(newer) and key not in seen and key not in seen_results and bad==0)
        if g['status']=='final' or key in quarantined or anonymous or not missing_confirmed:new[key]=g
        else:
            unchanged={**g,'status':'unconfirmed','aScore':None,'bScore':None,'currentGame':None}
            if g['status']=='live':
                unchanged['lastLiveScore']=[g.get('aScore'),g.get('bScore')]
                unchanged['lastLiveObservedAt']=g.get('liveObservedAt') or previous.get('checkedAt')
            unchanged.pop('liveObservedAt',None)
            new[key]=unchanged
    all_finals=[g['date'] or g['sourceDate'] for g in new.values() if g['status']=='final' and (g['date'] or g['sourceDate'])]
    newest=max(all_finals,default=None)
    cut=(dt.date.fromisoformat(newest)-dt.timedelta(days=13)).isoformat() if newest else today
    # User wants recent history, not a many-year backfill. Keep everything admitted since initial window.
    anchor=previous.get('collectionStart') or previous.get('archiveStart') or cut
    unresolved_cut=(dt.date.fromisoformat(today)-dt.timedelta(days=13)).isoformat()
    matches=[];archive=[]
    for key,g in new.items():
        date=g['date'] or g['sourceDate'] or ''
        if g['status']=='final':
            if date<anchor and key not in previous_by_id:continue
            if date>=cut:matches.append(g)
            else:archive.append(g)
        elif date>=unresolved_cut:matches.append(g)
    by_time=lambda g:(g['date'] or g['sourceDate'] or '',g.get('time') or '',g['id'])
    matches.sort(key=by_time);archive.sort(key=by_time)
    saved={g['id']:g for g in [*matches,*archive] if g['status']=='final'}
    previous_finals={key:g for key,g in previous_by_id.items() if g['status']=='final'}
    if not previous_finals.keys()<=saved.keys():raise ValueError('previous final would be lost')
    for key,old in previous_finals.items():
        g=saved[key]
        if (old['aScore'],old['bScore'])!=(g['aScore'],g['bScore']) and g.get('previousScore')!=[old['aScore'],old['bScore']]:
            raise ValueError('score changed without correction record')
    # The old snapshot is migrated in-place, preserving all collected final IDs.
    return {'schema':'arena-pulse-lol-trix-series-v2','license':'CC BY-SA 3.0','checkedAt':checked,'sourceUpcomingModified':stamps[0] if availability[0] else previous.get('sourceUpcomingModified'),'sourceResultsModified':stamps[1] if availability[1] else previous.get('sourceResultsModified'),'feedsAvailable':{'upcoming':availability[0],'results':availability[1]},'archiveStart':cut,'archiveLatest':newest,'collectionStart':anchor,'archivedFinals':archive,'ignoredOtherLeagues':unknown,'quarantinedRows':bad,'quarantinedIds':sorted(quarantined),'sourceCounts':source_counts,'sourceCatalog':catalog if catalog is not None else previous.get('sourceCatalog',[]),'catalogAvailable':catalog is not None,'matches':matches}
def load_previous(path):
    if not path.exists():return {}
    return json.loads(path.read_text().split('export const lolSeriesSnapshot=',1)[1].rstrip(';\n'))
def main():
    p=argparse.ArgumentParser();p.add_argument('--upcoming',type=pathlib.Path);p.add_argument('--results',type=pathlib.Path);p.add_argument('--upcoming-modified');p.add_argument('--catalog',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,default=OUT);args=p.parse_args()
    if bool(args.upcoming)!=bool(args.results):p.error('supply both local source files or neither')
    catalog=None;availability=(True,True)
    if args.upcoming:
        up,results=read_feed(args.upcoming),read_feed(args.results);stamps=[args.upcoming_modified,None]
        if args.catalog:catalog=read_catalog(read_feed(args.catalog,'leagues'))
    else:
        def optional(kind):
            try:
                rows,stamp=fetch(kind)
                if not publication_available(stamp,None,iso_now()):raise ValueError('missing/invalid source publication date')
                return rows,stamp,True
            except (ValueError,TypeError,subprocess.SubprocessError,OSError) as exc:
                print(kind,'feed unavailable; retaining previous data:',type(exc).__name__);return [],None,False
        up,stamp1,ok1=optional('upcoming');results,stamp2,ok2=optional('results');stamps=[stamp1,stamp2];availability=(ok1,ok2)
        try:catalog=read_catalog(fetch('catalog')[0])
        except (ValueError,TypeError,subprocess.SubprocessError,OSError) as exc:
            print('Catalog unavailable; continue with match feeds and preserve previous inventory:',type(exc).__name__)
    old=load_previous(args.output);packet=build(up,results,old,iso_now(),stamps,catalog,availability)
    # Avoid redeploying unchanged data solely to bump a check timestamp.
    if all(old.get(k)==packet[k] for k in packet if k not in ('checkedAt','sourceUpcomingModified','sourceResultsModified')):
        print('Unchanged source fixture/result facts; no deployment');return
    comment='// Adapted factual match data: Trixcity (https://trixcity.lol/en/api) and Liquipedia (https://liquipedia.net/leagueoflegends/). CC BY-SA 3.0: https://creativecommons.org/licenses/by-sa/3.0/ . Selection and Taipei conversion by ARENA PULSE.\n'
    tmp=args.output.with_suffix(args.output.suffix+'.tmp');tmp.write_text(comment+'export const lolSeriesSnapshot='+json.dumps(packet,ensure_ascii=False,separators=(',',':'))+';\n');tmp.replace(args.output)
    from collections import Counter
    print('Validated source records:',len(packet['matches']),dict(Counter(g['status'] for g in packet['matches'])),'archive',packet['archiveStart'],packet['archiveLatest'],'preserved older finals',len(packet['archivedFinals']),'quarantined',packet['quarantinedRows'],'catalog',len(packet['sourceCatalog']))
if __name__=='__main__': main()

