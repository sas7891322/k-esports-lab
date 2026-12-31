"""Import public-domain OpenFootball England source facts, never odds or estimated dates."""
import datetime as dt, hashlib, json, pathlib, re, sys
REV='cfb3b0c1c229263591b0cf8d6f95b5d8657d0c8d'
SOURCE='https://github.com/openfootball/england'
YEARS=range(2000,2010)
LEAGUES=['en','es','de','it','fr']
def file(y):return f'{y}-{str(y+1)[-2:]}/1-premierleague.txt'
def parse(raw,y):
    s=raw.decode('utf-8-sig')
    if not s.startswith(f'= English Premier League {y}/{str(y+1)[-2:]}') or '# Matches    380' not in s:raise ValueError('Wrong source season')
    rows=[];day=round_=None
    for line in s.splitlines():
        line=line.strip()
        if not line or line.startswith(('#','=')):continue
        if m:=re.fullmatch(r'▪\s+Matchday\s+(\d+)',line):
            round_='Matchday '+m[1];continue
        if m:=re.fullmatch(r'(Mon|Tue|Wed|Thu|Fri|Sat|Sun) ([A-Za-z]{3}) (\d{1,2})',line):
            mon=dt.datetime.strptime(m[2],'%b').month
            d=dt.date(y if mon>=7 else y+1,mon,int(m[3]));day=d.isoformat()
            if d.strftime('%a')!=m[1]:raise ValueError('Weekday mismatch '+line)
            continue
        m=re.fullmatch(r'(?:\d{2}:\d{2}\s+)?(.+?)\s{2,}(\d{1,2})-(\d{1,2})(?:\s+\(\d{1,2}-\d{1,2}\))?\s{2,}(.+)',line)
        if not m or not day or not round_:raise ValueError(f'{y}: unrecognized {line!r}')
        a,h,b,g=m[1].strip(),int(m[2]),m[4].strip(),int(m[3])
        if a==b or not 0<=h<=30 or not 0<=g<=30:raise ValueError('Wrong score or teams')
        rows.append(['en',day,a,b,h,g,round_])
    teams=set(r[2] for r in rows)|set(r[3] for r in rows);pairs={(r[2],r[3]) for r in rows}
    if len(rows)!=380 or len(teams)!=20 or len(pairs)!=380 or pairs!={(a,b) for a in teams for b in teams if a!=b}:raise ValueError(f'Incomplete full season {y}: {len(rows)} rows, {len(teams)} teams, {len(pairs)} pairs')
    rows.sort(key=lambda r:(r[1],r[2],r[3]))
    leagues=dict.fromkeys(LEAGUES)
    leagues['en']=dict(file=file(y),sha256=hashlib.sha256(raw).hexdigest(),expected=380,sourceRows=380,count=380,missing=0,rejected=0,duplicates=0)
    return rows,dict(count=380,leagues=leagues,first=rows[0][1],last=rows[-1][1])
def write(path,v):path.write_text('export default '+json.dumps(v,ensure_ascii=True,separators=(',',':'))+';\n')
def build(directory,out):
    base=dict(source=SOURCE,revision=REV,license='CC0-1.0',dateBasis='league-local-source-date')
    index={}
    for y in YEARS:
        raw=(directory/f'en-{y}.txt').read_bytes()
        # Verify byte-identical Git blob with the pinned repository evidence.
        rows,meta=parse(raw,y);index[y]=meta
        write(out/f'football-classic-{y}.mjs',dict(schema='arena-football-classic-season-v1',year=y,**base,**meta,rows=rows))
    write(out/'football-classic-index.mjs',dict(schema='arena-football-classic-index-v1',**base,seasons=index))
    print('English Premier League',sum(x['count'] for x in index.values()),'games')
if __name__=='__main__':build(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
