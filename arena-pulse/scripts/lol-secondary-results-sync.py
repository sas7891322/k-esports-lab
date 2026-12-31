#!/usr/bin/env python3
"""Persist published completed series, not apparent live/estimated results.
CC BY-SA 3.0 match facts from Esports Schedule/Liquipedia."""
import argparse, datetime as dt, importlib.util, json, pathlib, re, subprocess, tempfile
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'public/lol-secondary-results-data.mjs'
PRIMARY=ROOT/'public/lol-series-data.mjs'
spec=importlib.util.spec_from_file_location('secondary',pathlib.Path(__file__).with_name('lol-secondary-sync.py'))
secondary=importlib.util.module_from_spec(spec);spec.loader.exec_module(secondary)
SOURCE=secondary.BASE+'results/'
EVENTS={v:k for k,v in secondary.EVENTS.items()}
EVENTS['world-championship-2026']='Worlds'
EVENTS.update({f'lcp-2027-{s}':'LCP' for s in ('split-1','split-2','split-3','season-1','season-2','season-3','spring','summer','winter')})
def norm(s):return ' '.join(s.casefold().split())
def pair(g):return sorted((norm(g['a']),norm(g['b'])))
def parse(html,checked,anchor):
    if 'Match data from Liquipedia, licensed under CC BY-SA 3.0' not in html or '<footer class="ef"' not in html or '<h1' not in html:
        raise ValueError('licence/page missing')
    # A page preview or error page is not the published result listing.
    if not re.search(r'\bLoL Esports results and VODs\b',html,re.I):raise ValueError('wrong page')
    p=secondary.Rows();p.feed(html);p.close()
    if p.row or len(p.rows)>500:raise ValueError('incomplete or excessive rows')
    seen=set();out=[]
    for row in p.rows:
        meta=row['meta'];event=meta.get('data-ev','')
        league=EVENTS.get(event) or secondary.event_league(event)
        if not league:continue
        key=meta.get('data-m','')
        if not re.fullmatch(r'[0-9a-f]{32}',key) or key in seen:raise ValueError('invalid/duplicate result identity')
        seen.add(key)
        a,b=(' '.join(''.join(row[k]).split()) for k in ('a','b'))
        if any(not 1<=len(t)<=120 or norm(t) in ('tbd','tba','unknown','?','to be determined') or any(ord(c)<32 for c in t) for t in (a,b)) or norm(a)==norm(b):continue
        score=re.fullmatch(r'([0-4])\s*:\s*([0-4])',''.join(row['bo']).strip())
        if not score:continue
        x,y=map(int,score.groups())
        # Result listing must explicitly mark one winning team and one winning score.
        # No BO text, ties, apparent live flags, or time-based conclusion.
        if x==y or row['winnerSides']!=['a' if x>y else 'b'] or row['winningScoreMarks']!=1:continue
        if len(row['times'])!=1:raise ValueError('expected one listed UTC time')
        when=dt.datetime.fromisoformat(row['times'][0]);ts=meta.get('data-ts','')
        if when.tzinfo is None or not re.fullmatch(r'\d{10}',ts) or when.timestamp()!=int(ts):raise ValueError('UTC mismatch')
        if when>=dt.datetime.fromisoformat(checked):continue
        utc=when.astimezone(dt.timezone.utc);day=utc.date().isoformat()
        if day<anchor:continue
        local=when.astimezone(dt.timezone(dt.timedelta(hours=8)))
        out.append(dict(id='ess:'+key,league=league,a=a,b=b,aScore=x,bScore=y,listedUtc=secondary.iso(when),sourceDate=day,localDate=local.date().isoformat(),localTime=local.strftime('%H:%M'),sourceUrl=secondary.BASE+'events/'+event+'/',observedAt=checked))
    return out
def aligned(r,p):
    return (r['aScore'],r['bScore']) if norm(r['a'])==norm(p['a']) else (r['bScore'],r['aScore'])
def primary_candidates(r,primary):
    return [p for p in primary if p.get('league')==r['league'] and pair(p)==pair(r) and p.get('startUtc')==r['listedUtc'] and re.fullmatch(r'trix:\d{1,12}',p.get('id',''))]
def exact_link(r,primary):
    candidates=primary_candidates(r,primary)
    if len(candidates)!=1:return None
    p=candidates[0];bo=p.get('bestOf');x,y=aligned(r,p)
    if bo not in (1,3,5,7) or max(x,y)!=bo//2+1 or x+y>bo:return None
    if p.get('date')!=r['localDate'] or p.get('time')!=r['localTime']:return None
    if p.get('status')=='final' and (x,y)!=(p.get('aScore'),p.get('bScore')):return None
    if p.get('status')=='live' and (isinstance(p.get('aScore'),int) and x<p['aScore'] or isinstance(p.get('bScore'),int) and y<p['bScore']):return None
    floor=p.get('lastLiveScore')
    if isinstance(floor,list) and len(floor)==2 and all(type(n) is int for n in floor) and (x<floor[0] or y<floor[1]):return None
    return dict(id=p['id'],league=p['league'],a=p['a'],b=p['b'],startUtc=p['startUtc'],date=p['date'],time=p['time'],bestOf=bo,sourceUrl=p.get('sourceUrl'))
def exact_secondary_link(r,primary,fixtures):
    # Same published match ID, event, teams, UTC time, and BO must all agree.
    # Any primary schedule for the same pair near this time blocks creating a second identity.
    if any(p.get('league')==r['league'] and pair(p)==pair(r) and p.get('startUtc') and abs((dt.datetime.fromisoformat(p['startUtc'])-dt.datetime.fromisoformat(r['listedUtc'])).total_seconds())<86400 for p in primary):return None
    candidates=[p for p in fixtures if p.get('id')==r['id'] and p.get('league')==r['league'] and pair(p)==pair(r) and p.get('sourceUrl')==r['sourceUrl'] and p.get('startUtc')==r['listedUtc'] and p.get('status')=='scheduled']
    if len(candidates)!=1:return None
    p=candidates[0];bo=p.get('bestOf');x,y=aligned(r,p)
    if bo not in (1,3,5,7) or max(x,y)!=bo//2+1 or x+y>bo or p.get('date')!=r['localDate'] or p.get('time')!=r['localTime']:return None
    return dict(id=p['id'],league=p['league'],a=p['a'],b=p['b'],startUtc=p['startUtc'],date=p['date'],time=p['time'],bestOf=bo,sourceUrl=p['sourceUrl'])
def build(old,rows,primary,checked,available=True,fixtures=(),quarantined_fixtures=()):
    records={r['id']:r.copy() for r in old.get('results',[])}
    quarantined=set(old.get('quarantinedResultIds',[]))|set(quarantined_fixtures)
    fixtures=[f for f in fixtures if f.get('id') not in quarantined]
    if available:
        for row in rows:
            prev=records.get(row['id'])
            if prev:
                # A stable result identity must keep its original teams, time and event.
                if any(prev[k]!=row[k] for k in ('league','a','b','listedUtc','sourceUrl')):
                    print('Result identity changed, quarantined prior observation:',row['id']);quarantined.add(row['id']);continue
                if (prev['aScore'],prev['bScore'])==(row['aScore'],row['bScore']):continue
                if prev.get('link'):
                    bo=prev['link'].get('bestOf');x,y=aligned(row,prev['link'])
                    if bo not in (1,3,5,7) or max(x,y)!=bo//2+1 or x+y>bo:
                        print('Invalid correction for known BO, kept previous:',row['id']);continue
                row={**row,'scoreRevisions':[*prev.get('scoreRevisions',[]),{'score':[prev['aScore'],prev['bScore']],'observedAt':prev['observedAt']}]}
                if prev.get('link'):row['link']=prev['link']
                if prev.get('linkBlocked'):row['linkBlocked']=True
            records[row['id']]=row
    # Bind exact previously known fixture IDs only. No fuzzy team/date-only promotion of a series.
    for key,r in records.items():
        if key in quarantined:continue
        link=exact_link(r,primary)
        if link and (not r.get('link') or r['link']['id'].startswith('ess:') or r['link']['id']==link['id']):
            updated={**r,'link':link};updated.pop('linkBlocked',None);records[key]=updated
        elif primary_candidates(r,primary):
            # Preserve the evidence but never restore this disputed final later
            # if the primary fixture drops out of its recent publication.
            records[key]={**r,'linkBlocked':True}
        elif not r.get('link') and not r.get('linkBlocked'):
            link=exact_secondary_link(r,primary,fixtures)
            if link:records[key]={**r,'link':link}
    packet=dict(schema='arena-pulse-lol-secondary-results-v1',license='CC BY-SA 3.0',sourceUrl=SOURCE,state='available' if available else 'unavailable',results=sorted(records.values(),key=lambda r:(r['listedUtc'],r['id'])))
    if quarantined:packet['quarantinedResultIds']=sorted(quarantined)
    return packet
def load(path,export):
    return json.loads(path.read_text().split('export const '+export+'=',1)[1].rstrip(';\n')) if path.exists() else {}
def fetch():
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/'results.html'
        subprocess.run(['curl','--fail','--silent','--show-error','--max-time','20','--max-filesize','3000000','--proto','=https','--output',str(p),SOURCE],check=True)
        return p.read_text()
def main():
    p=argparse.ArgumentParser();p.add_argument('--page',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,default=OUT);args=p.parse_args()
    saved=load(PRIMARY,'lolSeriesSnapshot');anchor=saved.get('collectionStart') or saved.get('archiveStart')
    if not isinstance(anchor,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',anchor):raise ValueError('missing collection anchor')
    checked=secondary.now();old=load(args.output,'lolSecondaryResultsSnapshot')
    try:rows=parse(args.page.read_text() if args.page else fetch(),checked,anchor);available=True
    except (ValueError,TypeError,OSError,subprocess.SubprocessError) as exc:
        print('Results source unavailable; preserve prior facts:',type(exc).__name__);rows=[];available=False
    fixture_packet=load(secondary.OUT,'lolSecondarySnapshot')
    packet=build(old,rows,[*saved.get('matches',[]),*saved.get('archivedFinals',[])],checked,available,fixture_packet.get('fixtureLedger',[]),fixture_packet.get('quarantinedFixtureIds',[]))
    if packet==old:print('Unchanged result facts; no deployment');return
    comment='// Adapted completed-series facts from Esports Schedule / Liquipedia, CC BY-SA 3.0: https://creativecommons.org/licenses/by-sa/3.0/ ; https://esportsschedule.com/league-of-legends/results/ ; https://liquipedia.net/leagueoflegends/ . Selection and Taipei conversion by ARENA PULSE.\n'
    tmp=args.output.with_suffix('.tmp');tmp.write_text(comment+'export const lolSecondaryResultsSnapshot='+json.dumps(packet,ensure_ascii=False,separators=(',',':'))+';\n');tmp.replace(args.output)
    print('Saved results:',len(packet['results']),'state:',packet['state'])
if __name__=='__main__':main()
