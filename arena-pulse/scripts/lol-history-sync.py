#!/usr/bin/env python3
"""Download public ChainCC team CSV, retain factual per-game outcomes only."""
import argparse, csv, datetime as dt, gzip, io, json, pathlib, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/lol-source-data.mjs'
SOURCE = 'https://chaincc.lol/free/data'
LEAGUES = {'LCK':'LCK','LPL':'LPL','LEC':'LEC','LCS':'LCS','CBLOL':'CBLOL','LCP':'LCP','PCS':'PCS','VCS':'VCS','LJL':'LJL','WLDs':'Worlds','MSI':'MSI','FST':'First Stand','EWC':'EWC','DCup':'德瑪西亞盃','KeSPA Cup':'KeSPA Cup'}
TZ = dt.timezone(dt.timedelta(hours=8))
def parse(data, year):
    required = {'game_id','date','league','year','game_number','side','team_id','team_name','opponent_team_name','result'}
    if len(data)>8_000_000: raise ValueError('file too large')
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:
        raw=f.read(80_000_001)
    if len(raw)>80_000_000: raise ValueError('expanded CSV too large')
    reader=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
    if not required.issubset(reader.fieldnames or []): raise ValueError('CSV schema changed')
    grouped={}
    for row in reader:
        if row['league'] not in LEAGUES: continue
        if row['year']!=str(year): raise ValueError('unexpected source season')
        key=row['game_id']
        if not key or len(key)>200: raise ValueError('bad game identity')
        grouped.setdefault(key,[]).append(row)
    if len(grouped)<2: raise ValueError('insufficient designated league data')
    games=[]
    rejected=0
    for key,pair in grouped.items():
        if len(pair)!=2 or {r['side'].lower() for r in pair}!={'blue','red'} or {r['result'].upper() for r in pair}!={'TRUE','FALSE'}:
            rejected+=1; continue
        a,b=sorted(pair,key=lambda r:r['side'].lower())
        if (any(a[f]!=b[f] for f in ('league','year','date','game_number')) or a['team_name']!=b['opponent_team_name'] or b['team_name']!=a['opponent_team_name'] or not a['team_name'] or not b['team_name'] or not a['team_id'] or not b['team_id'] or a['team_id']==b['team_id']):
            rejected+=1; continue
        try:
            when=dt.datetime.fromisoformat(a['date'])
            if when.tzinfo is not None: when=when.astimezone(TZ)
            else: when=when.replace(tzinfo=dt.timezone.utc).astimezone(TZ)
            number=int(a['game_number'])
            if number not in range(1,6): raise ValueError
        except ValueError:
            rejected+=1; continue
        games.append({'id':f'chaincc:{year}:{key}','league':LEAGUES[a['league']], 'date':when.date().isoformat(), 'number':number,'a':a['team_name'],'b':b['team_name'],'winner':'a' if a['result'].upper()=='TRUE' else 'b'})
    if not games or rejected>len(grouped)*.10: raise ValueError('too many malformed games')
    return games,rejected
def download(year):
    url=f'https://chaincc.lol/data/chaincc-teams-{year}.csv.gz'
    req=urllib.request.Request(url,headers={'User-Agent':'ARENA-PULSE/1.0 (daily public CSV historical facts; https://github.com/sas7891322/arena-pulse)'})
    with urllib.request.urlopen(req,timeout=30) as f:
        if f.geturl()!=url: raise ValueError('unexpected redirect')
        data=f.read(8_000_001)
    return data
def packet(all_games, rejected, today, previous=None, available_years=None, unavailable_years=None):
    previous=previous or {}
    eligible=[g for g in all_games if g['date']<=today.isoformat()]
    if not eligible: raise ValueError('no dated historical games')
    latest=max(g['date'] for g in eligible)
    # Around New Year a new annual file may not exist yet. A partial successful
    # download must not make an already saved later game disappear or move the window back.
    if previous.get('latest') and latest<previous['latest']:
        if not unavailable_years:raise ValueError('source regressed; existing archive retained')
        latest_record=[g for g in [*previous.get('games',[]),*previous.get('archivedGames',[])] if g['date']==previous['latest']]
        if not latest_record or any(int(g['id'].split(':',2)[1]) in (available_years or []) for g in latest_record):
            raise ValueError('available source regressed; existing archive retained')
        latest=previous['latest']
    recent_from=(today-dt.timedelta(days=13)).isoformat()
    archive_from=(dt.date.fromisoformat(latest)-dt.timedelta(days=13)).isoformat()
    anchor=previous.get('collectionStart') or previous.get('windowStart') or archive_from
    if len({g['id'] for g in eligible})!=len(eligible): raise ValueError('duplicate ID')
    # Preserve earlier collected outcomes; do not backfill years before the original recent window.
    previous_by_id={g['id']:g for g in [*previous.get('archivedGames',[]),*previous.get('games',[])]}
    saved=previous_by_id.copy()
    for g in eligible:
        if g['date']<anchor and g['id'] not in saved:continue
        old=saved.get(g['id'])
        if old and any(old[f]!=g[f] for f in ('league','a','b','number')):
            raise ValueError('source changed map identity; existing archive retained')
        if old and old['winner']!=g['winner']:
            g={**g,'winnerRevisions':[*old.get('winnerRevisions',[]),{'winner':old['winner'],'correctedDate':today.isoformat()}]}
        elif old and 'winnerRevisions' in old:g={**g,'winnerRevisions':old['winnerRevisions']}
        saved[g['id']]=g
    sortkey=lambda g:(g['date'],g['league'],g['a'],g['b'],g['number'],g['id'])
    selected=sorted([g for g in saved.values() if g['date']>=archive_from],key=sortkey,reverse=True)
    archived=sorted([g for g in saved.values() if g['date']<archive_from],key=sortkey,reverse=True)
    if not previous_by_id.keys()<={g['id'] for g in [*selected,*archived]}:raise ValueError('previous map outcome would be lost')
    missing={g['id'] for g in previous.get('games',[]) if g['date']>=archive_from and (available_years is None or int(g['id'].split(':',2)[1]) in available_years)}-{g['id'] for g in eligible}
    return {'source':'ChainCC','sourceUrl':SOURCE,'license':'CC BY 4.0','windowDays':14,'latest':latest,'windowStart':archive_from,'checkedDate':today.isoformat(),'recentFrom':recent_from,'recentCount':sum(g['date']>=recent_from for g in eligible),'rejected':rejected,'collectionStart':anchor,'retainedMissing':len(missing),'availableYears':sorted(available_years or []),'unavailableYears':sorted(unavailable_years or []),'archivedGames':archived,'games':selected}
def main():
    p=argparse.ArgumentParser();p.add_argument('--file',type=pathlib.Path);p.add_argument('--date',type=dt.date.fromisoformat);p.add_argument('--output',type=pathlib.Path,default=OUT)
    args=p.parse_args(); today=args.date or dt.datetime.now(TZ).date()
    years=[today.year]
    if today.month==1 and today.day<=14 and not args.file: years.insert(0,today.year-1)
    games=[];rejected=0;available=[];unavailable=[]
    for y in years:
        try:
            data=args.file.read_bytes() if args.file else download(y)
            found,bad=parse(data,y);games+=found;rejected+=bad;available.append(y)
        except (OSError,ValueError,EOFError) as exc:
            if args.file:raise
            unavailable.append(y);print(f'Annual source {y} unavailable; preserve existing games: {type(exc).__name__}')
    if not available:raise ValueError('all annual files unavailable; no publication')
    previous=json.loads(args.output.read_text().split('export const lolHistorySnapshot=',1)[1].rstrip(';\n')) if args.output.exists() else {}
    result=packet(games,rejected,today,previous,available,unavailable)
    if all(previous.get(k)==result[k] for k in result if k not in ('checkedDate','recentFrom','recentCount')):
        print('unchanged source archive; no deployment')
        return
    tmp=args.output.with_suffix(args.output.suffix+'.tmp')
    tmp.write_text('// ChainCC (CC BY 4.0), adapted: selected league IDs, source dates interpreted UTC, winners only.\nexport const lolHistorySnapshot='+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n')
    tmp.replace(args.output)
    print(f"validated archive: {len(result['games'])} individual games; rolling current 14 days: {result['recentCount']}; newest {result['latest']}; preserved older games {len(result['archivedGames'])}; rejected {rejected}")
if __name__=='__main__': main()
