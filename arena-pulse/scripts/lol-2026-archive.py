#!/usr/bin/env python3
"""One-time historical expansion using the existing licensed ChainCC team CSV parser."""
import argparse, datetime as dt, hashlib, importlib.util, json, pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
YEAR=2026
SOURCE='https://chaincc.lol/free/data'
FILE='https://chaincc.lol/data/chaincc-teams-2026.csv.gz'
LEAGUES=['LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL','Worlds','MSI','First Stand','EWC','德瑪西亞盃','KeSPA Cup']
def parser():
    spec=importlib.util.spec_from_file_location('history_sync',ROOT/'scripts/lol-history-sync.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod

def build(games,rejected,sha,observed):
    today=observed.astimezone(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    counts={l:0 for l in LEAGUES};seen=set();rows=[];excluded=0
    for g in games:
        if g['id'] in seen:raise ValueError('duplicate game ID')
        seen.add(g['id']);when=dt.date.fromisoformat(g['date'])
        if when.year!=YEAR or g['date']>today:
            excluded+=1;continue
        if g['league'] not in counts or not g['id'].startswith('chaincc:2026:') or len(g['id'])>220 or any(not isinstance(g[k],str) or not 1<=len(g[k])<=120 or any(ord(c)<32 for c in g[k]) for k in ('a','b')) or g['a']==g['b'] or g['number'] not in range(1,6) or g['winner'] not in ('a','b'):
            excluded+=1;continue
        rows.append([g['id'],g['league'],g['date'],g['number'],g['a'],g['b'],g['winner']]);counts[g['league']]+=1
    if not 1_500<=len(rows)<=8_000 or sum(n>0 for n in counts.values())<8:raise ValueError('historical coverage unexpectedly incomplete')
    rows.sort(key=lambda r:(r[2],r[1],r[0]))
    return dict(schema='arena-lol-history-2026-v1',season=YEAR,source=SOURCE,file=FILE,license='CC BY 4.0',observedAt=observed.astimezone(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),sha256=sha,dateBasis='source-utc-interpreted-to-taipei',rejected=rejected,excluded=excluded,sourceGames=len(games)+rejected,counts=counts,rows=rows)

def main():
    p=argparse.ArgumentParser();p.add_argument('--file',type=pathlib.Path);p.add_argument('output',type=pathlib.Path);a=p.parse_args();sync=parser()
    data=a.file.read_bytes() if a.file else sync.download(YEAR);games,rejected=sync.parse(data,YEAR)
    packet=build(games,rejected,hashlib.sha256(data).hexdigest(),dt.datetime.now(dt.timezone.utc));tmp=a.output.with_suffix('.tmp')
    tmp.write_text('export default '+json.dumps(packet,ensure_ascii=True,separators=(',',':'))+';\n');tmp.replace(a.output)
    print(json.dumps(dict(rows=len(packet['rows']),counts=packet['counts'],sourceGames=packet['sourceGames'],rejected=packet['rejected'],excluded=packet['excluded'],earliest=packet['rows'][0][2],latest=packet['rows'][-1][2],sha256=packet['sha256']),ensure_ascii=False))
if __name__=='__main__':main()
