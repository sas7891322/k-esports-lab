"""One-time import of the explicitly licensed, original Retrosheet season logs.
Keep source dates and team/league identities, retain scored ties, omit forfeits."""
import csv,datetime as dt,hashlib,importlib.util,io,json,pathlib,re,sys,zipfile,urllib.request
HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('retro',HERE/'mlb-retrosheet-import.py')
retro=importlib.util.module_from_spec(spec);spec.loader.exec_module(retro)
ROOT='https://www.retrosheet.org/gamelogs/'
TEAM_SOURCE='https://www.retrosheet.org/TEAMABR.TXT'
DECADES=[('gl1871_99',1871,1899),('gl1900_19',1900,1919),('gl1920_39',1920,1939),('gl1940_59',1940,1959),('gl1960_69',1960,1969),('gl1970_79',1970,1979),('gl1980_89',1980,1989),('gl1990_99',1990,1999),('gl2000_09',2000,2009)]
YEARS=range(1871,2010)
STAGES={'division':'gldv','league':'gllc','world':'glws','chronicle':'glct'}
LEAGUES={'NA','NL','AA','UA','PL','AL','FL'}
def hash_bytes(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def iso(s):
    if not re.fullmatch(r'\d{8}',s):raise ValueError('Invalid date '+repr(s))
    return dt.datetime.strptime(s,'%Y%m%d').date().isoformat()
def members(path,expected,allow_missing=False):
    if not 1<=path.stat().st_size<=50_000_000:raise ValueError('Invalid ZIP size')
    with zipfile.ZipFile(path) as z:
        files={}
        for stem in expected:
            matches=[m for m in z.infolist() if pathlib.PurePosixPath(m.filename).name.upper()==stem.upper()+'.TXT']
            if len(matches)!=1 and allow_missing:continue
            if len(matches)!=1 or not 1<=matches[0].file_size<=6_000_000:raise ValueError('Invalid member '+stem+' archive '+path.name+' members '+str(z.namelist()[:30]))
            files[stem]=z.read(matches[0]).decode('latin-1')
        return files
def teams(path):
    data={}
    if not 1<=path.stat().st_size<=100_000:raise ValueError('Invalid team file')
    for r in csv.reader(io.StringIO(path.read_text(encoding='latin-1'))):
        if not r or not any(r):continue
        if len(r)!=6:raise ValueError('Invalid team fields')
        code,league,city,nick,start,end=(s.strip() for s in r)
        if not re.fullmatch(r'[A-Z0-9]{3}',code) or league not in LEAGUES or not start.isdigit() or not end.isdigit() or not city:raise ValueError('Invalid team identity '+repr(r))
        name=' '.join(x for x in [city,nick] if x)
        data.setdefault(code+'-'+league,[]).append((int(start),int(end),name))
    if len(data)<120:raise ValueError('Incomplete team file')
    return data
def parse(raw,y,teams):
    rows=[];known={};seen=set();short_rows=0;stats=dict(sourceRows=0,excluded=0,missingLineScores=0,ties=0,unknownTeams=0)
    for r in csv.reader(io.StringIO(raw)):
        if not r or not any(r):continue
        stats['sourceRows']+=1
        # Source rows may omit unused trailing player/umpire fields. Only use
        # the complete score/date prefix, with positions validated below.
        if not 21<=len(r)<=161:raise ValueError('Invalid score prefix width '+str(y)+' '+str(len(r)))
        if len(r)<161:short_rows+=1
        day=iso(r[0]);num=r[1]
        if not day.startswith(str(y)+'-') or not re.fullmatch(r'[0-9A-Z]',num):raise ValueError('Invalid game key '+repr(r[:8]))
        a,h=r[3]+'-'+r[4],r[6]+'-'+r[7]
        if not all(re.fullmatch(r'[A-Z0-9]{3}-(?:NA|NL|AA|UA|PL|AL|FL)',k) for k in (a,h)) or h==a:raise ValueError('Invalid team key '+repr(r[:8]))
        key=(day,num,h,a)
        if key in seen:raise ValueError('Duplicate game key '+str(key))
        seen.add(key)
        if r[14] or not all(re.fullmatch(r'\d{1,2}',s) for s in [r[9],r[10]]):stats['excluded']+=1;continue
        hs,as_=int(r[10]),int(r[9]);hi,ai=retro.innings(r[20],hs),retro.innings(r[19],as_)
        if not hi or not ai:hi,ai=[],[];stats['missingLineScores']+=1
        complete=None
        if r[13]:
            candidate=r[13].split(',')[0]
            if re.fullmatch(r'\d{8}',candidate):
                complete=iso(candidate)
                if complete<day:raise ValueError('Completion before game')
        for k in (h,a):
            labels={n for start,end,n in teams.get(k,[]) if start<=y<=end}
            if k not in known:known[k]=next(iter(labels)) if len(labels)==1 else k
        stats['ties']+=int(hs==as_)
        rows.append([day,num,h,a,hs,as_,hi,ai,complete])
    if short_rows:print('Source rows with unused trailing fields omitted',y,short_rows,flush=True)
    stats['unknownTeams']=sum(k==v for k,v in known.items())
    rows.sort(key=lambda r:tuple(r[:4]))
    if stats['sourceRows']!=len(rows)+stats['excluded']:raise ValueError('Row accounting')
    return rows,known,stats
def partition(raw):
    by={y:io.StringIO() for y in YEARS};writers={y:csv.writer(v) for y,v in by.items()}
    for r in csv.reader(io.StringIO(raw)):
        if not r or not any(r):continue
        y=int(iso(r[0])[:4])
        if y in writers:writers[y].writerow(r)
    return {y:v.getvalue() for y,v in by.items() if v.getvalue()}
def mod(path,data):path.write_text('export default '+json.dumps(data,ensure_ascii=True,separators=(',',':'))+';\n')
def build(directory,out):
    catalog=teams(directory/'TEAMABR.TXT');teamhash=hash_bytes(directory/'TEAMABR.TXT')
    observed=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
    data={};hashes={}
    for stem,lo,hi in DECADES:
        path=directory/(stem+'.zip');files=members(path,[f'GL{y}' for y in range(lo,hi+1)],allow_missing=True);hashes[stem]=hash_bytes(path)
        print('Aggregate',stem,'verified members',len(files),'expected',hi-lo+1,flush=True)
        for y in range(lo,hi+1):
            key=f'GL{y}'
            if key in files:data[y]={'regular':(files[key],stem)};continue
            individual=f'gl{y}';path=directory/(individual+'.zip')
            if not path.exists():
                with urllib.request.urlopen(ROOT+individual+'.zip',timeout=30) as response:
                    raw=response.read(6_000_001)
                    if len(raw)>6_000_000:raise ValueError('Oversized yearly ZIP')
                    path.write_bytes(raw)
            one=members(path,[key]);hashes[individual]=hash_bytes(path);data[y]={'regular':(one[key],individual)}
            print('Retrieved published individual year',y,flush=True)
    for kind,stem in STAGES.items():
        path=directory/(stem+'.zip');files=members(path,[stem]);hashes[stem]=hash_bytes(path)
        for y,raw in partition(files[stem]).items():data[y][kind]=(raw,stem)
    manifest={}
    for y in YEARS:
        packs=[];names={};seen=set()
        for kind,(raw,stem) in data[y].items():
            rows,clubs,stats=parse(raw,y,catalog)
            if kind=='regular' and not 100<=stats['sourceRows']<=2600:raise ValueError(f'Unexpected season coverage: {y} {stats}')
            if stats['excluded']>max(20,stats['sourceRows']*.1):raise ValueError(f'Too many excluded {y} {kind}: {stats}')
            for r in rows:
                key=tuple(r[:4])
                if key in seen:raise ValueError('Duplicate across stages '+repr(key))
                seen.add(key)
            names.update(clubs)
            packs.append(dict(season=y,kind=kind,source=ROOT+stem+'.zip',sha256=hashes[stem],**stats,rows=rows))
        p=dict(schema='arena-mlb-classic-year-v1',dateBasis='venue-local-date',attribution=retro.ATTRIBUTION,observedAt=observed,season=y,teams=names,packs=packs)
        mod(out/f'mlb-classic-{y}.mjs',p)
        manifest[y]=[{**{k:v for k,v in p.items() if k!='rows'},'count':len(p['rows'])} for p in packs]
        print(y,sum(len(p['rows']) for p in packs),sum(p['ties'] for p in packs),sum(p['excluded'] for p in packs),flush=True)
    i=dict(schema='arena-mlb-classic-index-v1',dateBasis='venue-local-date',attribution=retro.ATTRIBUTION,observedAt=observed,teamSource=TEAM_SOURCE,teamSha256=teamhash,years=manifest)
    mod(out/'mlb-classic-index.mjs',i)
    print('CLASSIC VERIFIED',json.dumps({key:sum(m[key] for v in manifest.values() for m in v) for key in ['count','ties','excluded','missingLineScores','unknownTeams']}))
if __name__=='__main__':build(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]))
