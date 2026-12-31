#!/usr/bin/env python3
"""Extract only publicly displayed, CC BY-SA match facts; no internal APIs/live guesses."""
import argparse, concurrent.futures, datetime as dt, json, pathlib, re, subprocess, tempfile
from html.parser import HTMLParser
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'public/lol-secondary-data.mjs'
ORIGIN='https://esportsschedule.com'
BASE=ORIGIN+'/league-of-legends/'
EVENTS={'LEC':'lec-2027-winter','LCK':'lck-2027-cup','LPL':'lpl-2027-league-cup','LCS':'lcs-2027-lock-in','PCS':'pcs-2027-split-1','VCS':'vcs-2027-spring','LJL':'ljl-2027-split-1','CBLOL':'cblol-2027-cup'}
URLS={k:BASE+'events/'+v+'/' for k,v in EVENTS.items()}
# LCP league page appears in the public catalogue; only explicit 2027 LCP event rows qualify.
URLS['LCP']=BASE+'leagues/lcp/'
# Discover future stage pages only from the public licensed catalogue. Never construct
# speculative fixture time or team data, and do not scrape unlicensed/internal endpoints.
MAX_DISCOVERED=6
CATALOGUE=BASE+'events/'
EVENT_PATTERN=re.compile(r'(lec|lck|lpl|lcs|pcs|vcs|ljl|cblol|lcp)-2027-(?:(?:winter|spring|summer|fall|cup|league-cup|lock-in|split-[123]|season-[123])(?:-(?:playoffs|play-ins|wild-card|qualifiers|placements|seeding|group-stage))?|grand-finals|regional-finals|promotion|promotion-wild-card-playoffs)')
INTERNATIONAL={'first-stand-2027':'First Stand','mid-season-invitational-2027':'MSI','msi-2027':'MSI','world-championship-2027':'Worlds','worlds-2027':'Worlds'}
def event_league(slug):
    m=EVENT_PATTERN.fullmatch(slug)
    return m[1].upper() if m else INTERNATIONAL.get(slug)
def remembered_events(previous,links=()):
    # The allowlist is derived only from published links or previously observed event URLs.
    return list(dict.fromkeys(slug for slug in [*previous.get('knownEventSlugs',[]),*links] if isinstance(slug,str) and event_league(slug) and slug not in EVENTS.values()))
def selected_events(previous,checked,links=()):
    # Keep checking already imported event pages even if they fall off the catalogue.
    prior=[g['sourceUrl'].removeprefix(BASE+'events/').rstrip('/') for r in previous.get('regions',{}).values() for g in [*r.get('matches',[]),*r.get('retainedMatches',[])] if g.get('startUtc','')>iso(dt.datetime.fromisoformat(checked)) and isinstance(g.get('sourceUrl'),str) and g['sourceUrl'].startswith(BASE+'events/')]
    active=remembered_events({},prior)
    pending=[slug for slug in remembered_events(previous,links) if slug not in active]
    # Active pages get priority but never starve newly published event pages.
    # If there are too many active pages, rotate rather than freezing refresh.
    day=dt.datetime.fromisoformat(checked).astimezone(UTC).date().toordinal()
    def rotate(items,room):
        if room<=0:return []
        if len(items)<=room:return items
        offset=day%len(items)
        return (items[offset:]+items[:offset])[:room]
    active_room=MAX_DISCOVERED-(1 if pending and len(active)>=MAX_DISCOVERED else 0)
    chosen=rotate(active,active_room)
    return chosen+rotate(pending,MAX_DISCOVERED-len(chosen))
def catalogue_event_links(html):
    if 'Match data from Liquipedia, licensed under CC BY-SA 3.0' not in html or '<footer class="ef"' not in html or '<h1' not in html:
        raise ValueError('catalogue license/page missing')
    links=re.findall(r'href=["\'](?:https://esportsschedule\.com)?/league-of-legends/events/([a-z0-9-]+)/["\']',html)
    return remembered_events({},links)
def discovered_events(html,previous,checked):
    return selected_events(previous,checked,catalogue_event_links(html))
VOID=set('area base br col embed hr img input link meta param source track wbr path circle'.split())
UTC=dt.timezone.utc
def now():return dt.datetime.now(UTC).isoformat(timespec='seconds')
def iso(t):return t.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')
class Rows(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.rows=[];self.stack=[];self.row=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs);classes=set((a.get('class') or '').split())
        if self.row is None:
            if tag=='div' and 'mr' in classes:
                self.row={'meta':a,'a':[],'b':[],'bo':[],'times':[],'winnerSides':[],'winningScoreMarks':0};self.stack=[(tag,None)]
            return
        if tag=='time':self.row['times'].append(a.get('datetime'))
        field='a' if 't1' in classes else 'b' if 't2' in classes else 'bo' if 'sc' in classes else None
        if field in ('a','b') and 'w' in classes:self.row['winnerSides'].append(field)
        if tag=='b' and 'w' in classes and any(f=='bo' for _,f in self.stack):self.row['winningScoreMarks']+=1
        if tag not in VOID:self.stack.append((tag,field))
    def handle_startendtag(self,tag,attrs):
        pass
    def handle_endtag(self,tag):
        if not self.row or tag in VOID:return
        if not self.stack or self.stack[-1][0]!=tag:
            raise ValueError('unexpected match row structure')
        self.stack.pop()
        if not self.stack:self.rows.append(self.row);self.row=None
    def handle_data(self,data):
        if self.row:
            field=next((f for _,f in reversed(self.stack) if f),None)
            if field:self.row[field].append(data)
def parse(html,league,checked,expected_event=None):
    if 'Match data from Liquipedia, licensed under CC BY-SA 3.0' not in html:
        raise ValueError('source license marker absent')
    p=Rows();p.feed(html);p.close()
    if p.row or len(p.rows)>500:raise ValueError('incomplete or oversized rows')
    if '<h1' not in html or '<footer class="ef"' not in html:raise ValueError('page incomplete')
    matches=[];seen=set()
    for row in p.rows:
        meta=row['meta'];event=meta.get('data-ev','')
        if expected_event:
            if event!=expected_event or event_league(event)!=league:raise ValueError('unexpected event')
        elif league=='LCP':
            if event_league(event)!=league:continue
        elif event!=EVENTS[league]:raise ValueError('unexpected event')
        key=meta.get('data-m','')
        if not re.fullmatch(r'[0-9a-f]{32}',key) or key in seen:raise ValueError('bad or duplicate match ID')
        seen.add(key)
        teams=[' '.join(''.join(row[k]).split()) for k in ('a','b')]
        bo=re.fullmatch(r'Bo([1357])',''.join(row['bo']).strip(),re.I)
        if not bo:continue  # Never interpret a rendered score or live flag as a future fixture.
        if any(not 1<=len(t)<=120 or t.casefold() in ('tbd','tba','unknown','?','to be determined') or any(ord(c)<32 for c in t) for t in teams) or teams[0].casefold()==teams[1].casefold():continue
        if len(row['times'])!=1:raise ValueError('expected one explicit time')
        when=dt.datetime.fromisoformat(row['times'][0]);ts=meta.get('data-ts','')
        if when.tzinfo is None or not re.fullmatch(r'\d{10}',ts) or when.timestamp()!=int(ts):raise ValueError('conflicting or missing UTC time')
        if when<=dt.datetime.fromisoformat(checked):continue
        local=when.astimezone(dt.timezone(dt.timedelta(hours=8)))
        matches.append(dict(id='ess:'+key,league=league,a=teams[0],b=teams[1],startUtc=iso(when),date=local.date().isoformat(),time=local.strftime('%H:%M'),bestOf=int(bo[1]),sourceUrl=BASE+'events/'+event+'/',status='scheduled',aScore=None,bScore=None,currentGame=None,sourceDate=None))
    return sorted(matches,key=lambda g:(g['startUtc'],g['id']))
def get_page(url):
    with tempfile.TemporaryDirectory() as tmp:
        p=pathlib.Path(tmp)/'page'
        subprocess.run(['curl','--fail','--silent','--show-error','--max-time','18','--max-filesize','2000000','--proto','=https','--output',str(p),url],check=True)
        return p.read_text()
def get(league):return get_page(URLS[league])
def load(path):
    return json.loads(path.read_text().split('export const lolSecondarySnapshot=',1)[1].rstrip(';\n')) if path.exists() else {}
def build(previous,checked,read,extra=(),read_event=None):
    regions={}
    extra_regions={event_league(e) for e in extra if event_league(e)}
    previous_regions={league for league,r in previous.get('regions',{}).items() if league not in URLS and isinstance(r,dict) and any(g.get('startUtc','')>iso(dt.datetime.fromisoformat(checked)) and event_league(g.get('sourceUrl','').removeprefix(BASE+'events/').rstrip('/'))==league for g in [*r.get('matches',[]),*r.get('retainedMatches',[])])}
    targets=[*URLS,*sorted((extra_regions|previous_regions)-set(URLS))]
    page_links=[]
    def one(league):
        old=previous.get('regions',{}).get(league,{})
        old_rows={g['id']:g for g in [*old.get('retainedMatches',[]),*old.get('matches',[])]}
        base=URLS.get(league);events=[e for e in extra if event_league(e)==league]
        pages=([(base,None)] if base else [])+[(BASE+'events/'+event+'/',event) for event in events]
        source=base or (pages[0][0] if pages else old['sourceUrl'])
        selected_urls={url for url,_ in pages}
        # A rotated-out event retains its verified fixture evidence only. Never
        # present it as confirmed by today's scan or erase its ledger silently.
        deferred={g['sourceUrl'] for g in old_rows.values() if g['startUtc']>iso(dt.datetime.fromisoformat(checked)) and g['sourceUrl'] not in selected_urls }
        good=0;failed=[];by_id={};conflicts=set();links=[]
        for url,event in pages:
            try:
                html=read(league) if event is None else read_event(event)
                records=parse(html,league,checked,expected_event=event)
                links.extend(catalogue_event_links(html))
                # An empty page cannot silently erase previously published future facts.
                previous_future=[g for g in old_rows.values() if g['startUtc']>iso(dt.datetime.fromisoformat(checked)) and (g['sourceUrl']==url or event is None and league=='LCP' and g['sourceUrl'] not in {BASE+'events/'+e+'/' for e in events})]
                if not records and previous_future:raise ValueError('previous future rows disappeared')
                good+=1
                for g in records:
                    key=g['id']
                    if key in by_id and by_id[key]!=g:
                        conflicts.add(key);by_id.pop(key,None)
                    elif key not in conflicts:by_id[key]=g
            except (ValueError,TypeError,OSError,subprocess.SubprocessError) as exc:
                print(league,url.removeprefix(BASE),'unavailable:',type(exc).__name__)
                failed.append(url)
        # LCP's league-wide page can also prove rows in a rotated-out event;
        # only defer an unchecked event if any earlier future ID was not seen.
        failed.extend(sorted(url for url in deferred if any(g['sourceUrl']==url and g['startUtc']>iso(dt.datetime.fromisoformat(checked)) and g['id'] not in by_id for g in old_rows.values())))
        failed=list(dict.fromkeys(failed))
        records=sorted(by_id.values(),key=lambda g:(g['startUtc'],g['id']))
        if not good or not records and (failed or conflicts) and old_rows:
            return league,dict(state='unavailable',sourceUrl=source,observedAt=old.get('observedAt'),matches=old.get('matches',[]),**({'retainedMatches':old['retainedMatches']} if old.get('retainedMatches') else {}),**({'conflictingIds':sorted(conflicts)} if conflicts else {})),links
        state='partial' if failed or conflicts else 'available'
        # Fresh validated rows remain visible on a partial refresh. Retained rows
        # are evidence only and can never masquerade as newly confirmed fixtures.
        region=dict(state=state,sourceUrl=source,matches=records)
        if state=='partial':
            if conflicts:region['conflictingIds']=sorted(conflicts)
            region['confirmedSourceUrls']=sorted({g['sourceUrl'] for g in records})
            region['failedSourceUrls']=failed
            region['retainedMatches']=sorted((g for key,g in old_rows.items() if key not in by_id and key not in conflicts),key=lambda g:(g['startUtc'],g['id']))
        changed=any(region.get(k)!=old.get(k) for k in ('state','sourceUrl','matches','confirmedSourceUrls','failedSourceUrls','retainedMatches','conflictingIds'))
        region['observedAt']=checked if changed else old.get('observedAt',checked)
        return league,region,links
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for league,region,links in pool.map(one,targets):
            regions[league]=region;page_links.extend(links)
    # Store exact scheduled evidence before an elapsed fixture drops out of the
    # upcoming feed. Only keep bounded recent/future observations; never infer a result.
    cutoff=iso(dt.datetime.fromisoformat(checked)-dt.timedelta(days=30))
    ledger={};conflicts=set(previous.get('quarantinedFixtureIds',[]))|{key for region in regions.values() for key in region.get('conflictingIds',[])}
    for g in [*previous.get('fixtureLedger',[]),*(g for r in previous.get('regions',{}).values() for g in [*r.get('matches',[]),*r.get('retainedMatches',[])]),*(g for r in regions.values() if r['state'] in ('available','partial') for g in r['matches'])]:
        if not isinstance(g,dict) or g.get('status')!='scheduled' or g.get('startUtc','')<cutoff or not re.fullmatch(r'ess:[a-f0-9]{32}',g.get('id','')):continue
        key=g['id'];old=ledger.get(key)
        if old and (old['league']!=g.get('league') or sorted([old['a'].casefold(),old['b'].casefold()])!=sorted([g['a'].casefold(),g['b'].casefold()]) or old['sourceUrl']!=g.get('sourceUrl')):
            conflicts.add(key)
        if key not in conflicts:ledger[key]=g
        else:ledger.pop(key,None)
    saved=sorted(ledger.values(),key=lambda g:(g['startUtc'],g['id']))
    if len(saved)>1000 or len(conflicts)>1000:raise ValueError('fixture evidence limit')
    packet=dict(schema='arena-pulse-lol-secondary-v1',license='CC BY-SA 3.0',regions=regions,fixtureLedger=saved)
    known=remembered_events(previous,[*extra,*page_links])
    if known:packet['knownEventSlugs']=known
    if conflicts:packet['quarantinedFixtureIds']=sorted(conflicts)
    return packet
def main():
    p=argparse.ArgumentParser();p.add_argument('--pages',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,default=OUT);args=p.parse_args()
    def read(league):
        return (args.pages/(league+'.html')).read_text() if args.pages else get(league)
    old=load(args.output);checked=now();extra=[];links=[]
    if not args.pages:
        try:links=catalogue_event_links(get_page(CATALOGUE))
        except (ValueError,TypeError,OSError,subprocess.SubprocessError):
            print('Catalogue unavailable; retry prior published event links')
        extra=selected_events(old,checked,links)
    packet=build(old,checked,read,extra,lambda event:get_page(BASE+'events/'+event+'/'))
    known=remembered_events(packet,[*links,*extra])
    if known:packet['knownEventSlugs']=known
    if old==packet:print('Unchanged public fixture facts; no deployment');return
    comment='// Adapted factual match data from Esports Schedule (https://esportsschedule.com/league-of-legends/) / Liquipedia (https://liquipedia.net/leagueoflegends/), CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/). Selection + Taipei conversion by ARENA PULSE.\n'
    tmp=args.output.with_suffix('.tmp');tmp.write_text(comment+'export const lolSecondarySnapshot='+json.dumps(packet,ensure_ascii=False,separators=(',',':'))+';\n');tmp.replace(args.output)
    print({k:(v['state'],len(v['matches'])) for k,v in packet['regions'].items()})
if __name__=='__main__':main()

