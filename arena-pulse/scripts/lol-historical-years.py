#!/usr/bin/env python3
"""Import licensed historical team outcomes; independent of the daily live/schedule pipeline."""
import argparse,csv,datetime as dt,gzip,hashlib,io,json,pathlib,urllib.request
YEARS=range(2014,2026);SOURCE='https://chaincc.lol/free/data';TZ=dt.timezone(dt.timedelta(hours=8))
# Match source codes explicitly; retain historically distinct competition names.
LEAGUES={v:v for v in ['LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL','MSI','EWC','KeSPA Cup','EU LCS','NA LCS','LMS','GPL','LTA','LTA North','LTA South','LLA','LLN','CLS','TCL','LCL','OPL','LCO','OGN','Rift Rivals','IEM','All-Star','Asian Games','IWCQ']}
LEAGUES.update({'WLDs':'Worlds','FST':'First Stand','DCup':'德瑪西亞盃','CBLoL':'CBLOL','EULCS':'EU LCS','NALCS':'NA LCS','LTAN':'LTA North','LTAS':'LTA South','LTA N':'LTA North','LTA S':'LTA South','LTA-N':'LTA North','LTA-S':'LTA South','RR':'Rift Rivals','RiftRivals':'Rift Rivals','KeSPA':'KeSPA Cup'})
LABELS=sorted(set(LEAGUES.values()))
def limits(year):return (180,1200,3) if year==2014 else (300,2000,3) if year==2015 else (500,8500,4)
def download(year):
    url=f'https://chaincc.lol/data/chaincc-teams-{year}.csv.gz'
    r=urllib.request.Request(url,headers={'User-Agent':'ARENA-PULSE/1.0 (licensed historical score import; https://github.com/sas7891322/arena-pulse)'})
    with urllib.request.urlopen(r,timeout=35) as f:
        if f.geturl()!=url:raise ValueError('Unexpected source redirect')
        data=f.read(8_000_001)
    if len(data)>8_000_000:raise ValueError('Oversized source')
    return data
def valid_name(s):return isinstance(s,str) and 1<=len(s)<=120 and bool(s.strip()) and not any(ord(c)<32 for c in s)
def parse(data,year,strict=True):
    if len(data)>8_000_000:raise ValueError('Oversized source')
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:raw=f.read(80_000_001)
    if len(raw)>80_000_000:raise ValueError('Oversized expanded source')
    reader=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
    fields={'game_id','date','league','year','game_number','side','team_id','team_name','opponent_team_name','result'}
    if not fields.issubset(reader.fieldnames or []):raise ValueError('Source schema changed')
    grouped={};source_counts={};other=0
    for r in reader:
        league=r['league'];source_counts[league]=source_counts.get(league,0)+1
        if league not in LEAGUES:other+=1;continue
        if r['year']!=str(year):raise ValueError('Unexpected source season')
        key=r['game_id']
        if not key or len(key)>200:raise ValueError('Invalid source game identity')
        grouped.setdefault(key,[]).append(r)
    counts={l:0 for l in LABELS};rows=[];rejected=excluded=0
    for key,pair in grouped.items():
        if len(pair)!=2 or {r['side'].lower() for r in pair}!={'blue','red'} or {r['result'].upper() for r in pair}!={'TRUE','FALSE'}:
            rejected+=1;continue
        a,b=sorted(pair,key=lambda r:r['side'].lower())
        if any(a[f]!=b[f] for f in ('league','year','date','game_number')) or not valid_name(a['team_name']) or not valid_name(b['team_name']) or a['team_name']==b['team_name'] or a['team_name']!=b['opponent_team_name'] or b['team_name']!=a['opponent_team_name'] or (a['team_id'] and b['team_id'] and a['team_id']==b['team_id']):
            rejected+=1;continue
        try:
            t=dt.datetime.fromisoformat(a['date'])
            t=t.astimezone(TZ) if t.tzinfo else t.replace(tzinfo=dt.timezone.utc).astimezone(TZ)
            n=int(a['game_number'])
            if not 1<=n<=5:raise ValueError('Invalid game number')
        except (ValueError,TypeError):rejected+=1;continue
        if t.year!=year:excluded+=1;continue
        l=LEAGUES[a['league']];counts[l]+=1
        rows.append([f'chaincc:{year}:{key}',l,t.date().isoformat(),n,a['team_name'],b['team_name'],'a' if a['result'].upper()=='TRUE' else 'b'])
    lo,hi,min_league=limits(year)
    if strict and (not lo<=len(rows)<=hi or sum(n>0 for n in counts.values())<min_league or rejected>len(grouped)*.30):raise ValueError(f'Unexpected coverage {year}: {len(rows)} valid, {rejected} rejected, {source_counts}')
    rows.sort(key=lambda r:(r[2],r[1],r[0]))
    return dict(rows=rows,counts=counts,rejected=rejected,excluded=excluded,sourceGames=len(grouped),unselectedTeamRows=other,sourceLeagueRows=source_counts)
def build(year,data,observed):
    p=parse(data,year);codes=p.pop('sourceLeagueRows');print('SOURCE_LEAGUES',year,json.dumps(codes,ensure_ascii=True))
    return dict(schema='arena-lol-history-year-v1',season=year,source=SOURCE,file=f'https://chaincc.lol/data/chaincc-teams-{year}.csv.gz',license='CC BY 4.0',dateBasis='source-utc-interpreted-to-taipei',observedAt=observed,sha256=hashlib.sha256(data).hexdigest(),**p)
def write(path,p):
    temp=path.with_suffix('.tmp');temp.write_text('export default '+json.dumps(p,ensure_ascii=True,separators=(',',':'))+';\n');temp.replace(path)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('output',type=pathlib.Path);a=ap.parse_args()
    observed=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z');index={}
    for y in YEARS:
        p=build(y,download(y),observed);m={k:p[k] for k in ('season','file','sha256','counts','rejected','excluded','sourceGames','unselectedTeamRows')}
        m.update(count=len(p['rows']),earliest=p['rows'][0][2],latest=p['rows'][-1][2]);index[y]=m
        write(a.output/f'lol-archive-year-{y}.mjs',p)
        print('ARCHIVE_YEAR',y,json.dumps(dict(count=m['count'],rejected=m['rejected'],excluded=m['excluded'],counts={l:n for l,n in m['counts'].items() if n}),ensure_ascii=True))
    manifest=dict(schema='arena-lol-history-year-index-v1',source=SOURCE,license='CC BY 4.0',dateBasis='source-utc-interpreted-to-taipei',observedAt=observed,years=index)
    write(a.output/'lol-archive-years-index.mjs',manifest)
    print('ARCHIVE_TOTAL',sum(m['count'] for m in index.values()),'rejected',sum(m['rejected'] for m in index.values()),'excluded',sum(m['excluded'] for m in index.values()))
if __name__=='__main__':main()
