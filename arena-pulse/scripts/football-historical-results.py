#!/usr/bin/env python3
"""Build a read-only scoreboard archive from a pinned public-domain source."""
import argparse, concurrent.futures, datetime as dt, hashlib, json, pathlib, re, urllib.request
SOURCE='https://github.com/openfootball/football.json'
REV='d2e7f3a19cc33c927bc094a6206e6251475cfa20'
YEARS=range(2010,2026)
LEAGUES={'en':2010,'de':2010,'es':2012,'it':2013,'fr':2014}
BAD_STATES={'cancelled','canceled','postponed','abandoned','suspended','delayed','live','scheduled','in progress','not started'}
def season(y):return f'{y}-{str(y+1)[-2:]}'
def source_path(y,league):return f'{season(y)}/{league}.1.json'
def expected(y,league):return 306 if league=='de' or league=='fr' and y>=2023 else 380
def safe_text(v,n=120):return isinstance(v,str) and 0<len(v)<=n and bool(v.strip()) and not any(ord(c)<32 for c in v)
def score_ok(s):return isinstance(s,list) and len(s)==2 and all(type(n) is int and 0<=n<=30 for n in s)
def date_ok(s,y):
    if not isinstance(s,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',s):return False
    try:d=dt.date.fromisoformat(s)
    except ValueError:return False
    return dt.date(y,7,1)<=d<dt.date(y+1,10,1)
def parse(data,y,league):
    if len(data)>1_000_000:raise ValueError('Oversized source')
    p=json.loads(data)
    if not isinstance(p,dict) or not safe_text(p.get('name')) or not isinstance(p.get('matches'),list):raise ValueError('Unknown source structure')
    if f'{y}/{str(y+1)[-2:]}' not in p['name'] and season(y) not in p['name']:raise ValueError(f'Unexpected source season: {p["name"]}')
    groups={};missing=rejected=duplicates=0
    raw=p['matches']
    if not 200<=len(raw)<=500:raise ValueError(f'Unexpected match count: {p["name"]} {len(raw)}')
    for m in raw:
        if not isinstance(m,dict):rejected+=1;continue
        s=m.get('score');ft=s.get('ft') if isinstance(s,dict) else s
        state=str(m.get('status','')).lower().strip()
        if state in BAD_STATES or ft is None or ft==[] or ft=={}:
            missing+=1;continue
        a,b,d,r=m.get('team1'),m.get('team2'),m.get('date'),m.get('round','')
        if not score_ok(ft) or not safe_text(a) or not safe_text(b) or a==b or not date_ok(d,y) or (r!='' and not safe_text(r,100)):
            rejected+=1;continue
        row=[league,d,a,b,*ft,r]
        groups.setdefault((a,b),[]).append(row)
    rows=[]
    for g in groups.values():
        if any(x!=g[0] for x in g[1:]):rejected+=len(g);continue
        duplicates+=len(g)-1;rows.append(g[0])
    if len(rows)<150 or rejected>len(raw)*0.15:raise ValueError(f'Unexpected valid score coverage: {p["name"]} {len(rows)} {rejected}')
    assert len(raw)==len(rows)+missing+rejected+duplicates
    return rows,dict(file=source_path(y,league),sha256=hashlib.sha256(data).hexdigest(),expected=expected(y,league),sourceRows=len(raw),count=len(rows),missing=missing,rejected=rejected,duplicates=duplicates)
def download(y,l):
    url=f'https://raw.githubusercontent.com/openfootball/football.json/{REV}/{source_path(y,l)}'
    req=urllib.request.Request(url,headers={'User-Agent':'ARENA-PULSE/1.0 (public-domain football archive)'})
    with urllib.request.urlopen(req,timeout=40) as f:
        if f.geturl()!=url:raise ValueError('Unexpected redirect')
        data=f.read(1_000_001)
    return parse(data,y,l)
def write(p,v):
    tmp=p.with_suffix('.tmp')
    tmp.write_text('export default '+json.dumps(v,ensure_ascii=True,separators=(',',':'))+';\n')
    tmp.replace(p)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('output',type=pathlib.Path);a=ap.parse_args()
    meta=dict(source=SOURCE,revision=REV,license='CC0-1.0',dateBasis='league-local-source-date')
    jobs=[(y,l) for y in YEARS for l,start in LEAGUES.items() if y>=start]
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        results=dict(zip(jobs,pool.map(lambda p:download(*p),jobs)))
    index={}
    for y in YEARS:
        rows=[];leagues={}
        for l,start in LEAGUES.items():
            if y<start:leagues[l]=None;continue
            matches,info=results[y,l];rows.extend(matches);leagues[l]=info
            print('LEAGUE',season(y),l,json.dumps(info,separators=(',',':')))
        rows.sort(key=lambda r:(r[1],r[0],r[2],r[3]))
        index[str(y)]=dict(count=len(rows),leagues=leagues,first=rows[0][1],last=rows[-1][1])
        write(a.output/f'football-archive-season-{y}.mjs',dict(schema='arena-football-archive-season-v1',year=y,**meta,**index[str(y)],rows=rows))
        print('SEASON',season(y),len(rows))
    write(a.output/'football-archive-index.mjs',dict(schema='arena-football-archive-index-v1',**meta,seasons=index))
    print('FOOTBALL_ARCHIVE_TOTAL',sum(x['count'] for x in index.values()),'files',len(jobs))
if __name__=='__main__':main()
