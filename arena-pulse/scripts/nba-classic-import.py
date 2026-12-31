"""Historical game score facts from FiveThirtyEight's CC BY 4.0 nba-elo archive.
Omit Elo, forecasts, and ABA. Each pair of rows must independently agree."""
import csv,datetime as dt,hashlib,json,pathlib,re,sys
REV='4c1ff5e3aef1816ae04af63218015066e186c147'
SOURCE=f'https://raw.githubusercontent.com/fivethirtyeight/data/{REV}/nba-elo/nbaallelo.csv'
YEARS=range(1946,2015)
def mod(p,data):p.write_text('export default '+json.dumps(data,ensure_ascii=True,separators=(',',':'))+';\n')
def parse(path):
    if not 1<=path.stat().st_size<=30_000_000:raise ValueError('Invalid NBA source size')
    groups={};aba=0
    with path.open(newline='',encoding='utf-8-sig') as f:
        reader=csv.DictReader(f)
        required={'game_id','lg_id','_iscopy','year_id','date_game','is_playoffs','team_id','fran_id','pts','opp_id','opp_fran','opp_pts','game_location','game_result'}
        if not required.issubset(reader.fieldnames or []):raise ValueError('Missing source fields')
        for r in reader:
            if r['lg_id']=='ABA':aba+=1;continue
            if r['lg_id']!='NBA':raise ValueError('Unexpected league '+r['lg_id'])
            g=r['game_id']
            if not re.fullmatch(r'[0-9A-Z]+',g) or len(g)>25:raise ValueError('Invalid NBA ID')
            groups.setdefault(g,[]).append(r)
    years={y:dict(rows=[],teams={}) for y in YEARS}
    rejected=0
    for g,pair in groups.items():
        if len(pair)!=2:raise ValueError('Unpaired game '+g)
        a,b=pair
        if {r['_iscopy'] for r in pair}!={'0','1'}:raise ValueError('Invalid copy flags '+g)
        for k in ['date_game','year_id','is_playoffs']:
            if a[k]!=b[k]:raise ValueError('Conflicting game metadata '+g)
        for x,z in [(a,b),(b,a)]:
            if x['team_id']!=z['opp_id'] or x['opp_id']!=z['team_id'] or x['fran_id']!=z['opp_fran'] or x['opp_fran']!=z['fran_id'] or x['pts']!=z['opp_pts'] or x['opp_pts']!=z['pts']:raise ValueError('Conflicting team scores '+g)
        y=int(a['year_id'])-1
        d=dt.datetime.strptime(a['date_game'],'%m/%d/%Y').date().isoformat()
        if y not in years or int(d[:4]) not in (y,y+1) or a['is_playoffs'] not in ('0','1'):raise ValueError('Unknown season '+g)
        if not all(re.fullmatch(r'[A-Z0-9]{3}',r['team_id']) and r['fran_id'] and len(r['fran_id'])<=100 for r in pair):raise ValueError('Unexpected team '+g)
        if {a['game_location'],b['game_location']}=={'A','H'}:
            if a['game_location']=='A':a,b=b,a
            loc='home'
        elif a['game_location']==b['game_location']=='N':
            if a['_iscopy']=='1':a,b=b,a
            loc='neutral'
        else:raise ValueError('Inconsistent game venue '+g)
        if not all(r['pts'].isdigit() and 0<=int(r['pts'])<=500 for r in pair):raise ValueError('Invalid score '+g)
        h,aw=int(a['pts']),int(b['pts'])
        if h==aw or a['team_id']==b['team_id'] or a['game_result']!=('W' if h>aw else 'L') or b['game_result']!=('W' if aw>h else 'L'):raise ValueError('Incompatible winner '+g)
        p=years[y]
        for r in pair:
            code,name=r['team_id'],r['fran_id']
            if code in p['teams'] and p['teams'][code]!=name:raise ValueError('Team franchise conflict '+code)
            p['teams'][code]=name
        p['rows'].append([g,d,'playoffs' if a['is_playoffs']=='1' else 'regular',a['team_id'],b['team_id'],h,aw,loc])
    for y,p in years.items():
        if not 100<=len(p['rows'])<=1500:raise ValueError('Coverage error '+str(y))
        p['rows'].sort(key=lambda r:(r[1],r[0]))
    return years,aba
def build(path,out):
    years,aba=parse(path);observed=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
    sha=hashlib.sha256(path.read_bytes()).hexdigest();manifest={}
    base=dict(source=SOURCE,revision=REV,license='CC BY 4.0',dateBasis='source-local-date',observedAt=observed,sha256=sha)
    for y,p in years.items():
        mod(out/f'nba-classic-{y}.mjs',dict(schema='arena-nba-classic-year-v1',season=y,**base,**p))
        manifest[y]=dict(count=len(p['rows']),regular=sum(r[2]=='regular' for r in p['rows']),playoffs=sum(r[2]=='playoffs' for r in p['rows']),earliest=p['rows'][0][1],latest=p['rows'][-1][1])
    mod(out/'nba-classic-index.mjs',dict(schema='arena-nba-classic-index-v1',**base,abaRowsExcluded=aba,years=manifest))
    print('NBA CLASSIC VERIFIED',sum(x['count'] for x in manifest.values()),'games; ABA source rows excluded',aba, 'dates',manifest[1946]['earliest'],manifest[2014]['latest'])
if __name__=='__main__':build(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
