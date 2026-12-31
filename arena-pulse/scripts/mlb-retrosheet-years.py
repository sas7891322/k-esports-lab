#!/usr/bin/env python3
"""Partition explicitly licensed Retrosheet 2010–2024 records by year."""
import argparse,csv,datetime as dt,hashlib,importlib.util,io,json,pathlib,re,zipfile
spec=importlib.util.spec_from_file_location('retro',pathlib.Path(__file__).with_name('mlb-retrosheet-import.py'))
retro=importlib.util.module_from_spec(spec);spec.loader.exec_module(retro)
YEARS=list(range(2010,2025));ROOT='https://www.retrosheet.org/gamelogs/'
SOURCES=('gl2010_19','gl2020_26','glwc','gldv','gllc','glws')
STAGES={'wildcard':'glwc','division':'gldv','league':'gllc','world':'glws'}
def bounds(year,kind):
    if kind=='regular':return (850,950) if year==2020 else (2200,2500)
    if kind=='wildcard':return (0,0) if year<2012 else (16,24) if year==2020 else (2,2) if year<=2021 else (8,12)
    return {'division':(12,20),'league':(8,14),'world':(4,7)}[kind]
def read_zip(path,expected):
    if not 1<=path.stat().st_size<=25_000_000:raise ValueError('Archive size')
    data=path.read_bytes();result={}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for stem in expected:
            members=[m for m in z.infolist() if m.filename.upper()==stem.upper()+'.TXT']
            if len(members)!=1 or not 1<=members[0].file_size<=5_000_000:raise ValueError('Invalid member '+stem)
            result[stem]=z.read(members[0]).decode('latin-1')
    return result,hashlib.sha256(data).hexdigest()
def partition(raw):
    out={y:io.StringIO() for y in YEARS};writers={y:csv.writer(v) for y,v in out.items()}
    for r in csv.reader(io.StringIO(raw)):
        if not r or not any(r):continue
        if not re.fullmatch(r'\d{8}',r[0]):raise ValueError('Malformed source date')
        y=int(r[0][:4])
        if y in writers:writers[y].writerow(r)
    return {y:v.getvalue() for y,v in out.items()}
def build(directory):
    data={};hashes={}
    for stem,years in [('gl2010_19',range(2010,2020)),('gl2020_26',range(2020,2025))]:
        files,sha=read_zip(directory/(stem+'.zip'),[f'GL{y}' for y in years]);hashes[stem]=sha
        for y in years:data[y]={'regular':(files[f'GL{y}'],stem)}
    for kind,stem in STAGES.items():
        files,sha=read_zip(directory/(stem+'.zip'),[stem]);hashes[stem]=sha
        for y,raw in partition(files[stem]).items():data[y][kind]=(raw,stem)
    observed=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
    packets={};manifest={}
    for y in YEARS:
        packs=[];seen=set()
        for kind,(raw,stem) in data[y].items():
            lo,hi=bounds(y,kind);rows,excluded,missing=retro.parse(raw,strict=kind=='regular',year=y)
            if not lo<=len(rows)<=hi:raise ValueError(f'Unexpected coverage {y} {kind} {len(rows)}')
            if kind!='regular' and any(not '09'<=r[0][5:7]<='11' for r in rows):raise ValueError('Bad postseason date')
            for row in rows:
                k=tuple(row[:4])
                if k in seen:raise ValueError(f'Duplicate across stages: {y} {kind}')
                seen.add(k)
            packs.append(dict(season=y,kind=kind,source=ROOT+stem+'.zip',sha256=hashes[stem],excluded=excluded,missingLineScores=missing,rows=rows))
        packets[y]=dict(schema='arena-mlb-retrosheet-year-v1',season=y,dateBasis='venue-local-date',attribution=retro.ATTRIBUTION,observedAt=observed,packs=packs)
        manifest[y]=[dict(kind=p['kind'],source=p['source'],sha256=p['sha256'],count=len(p['rows']),excluded=p['excluded'],missingLineScores=p['missingLineScores']) for p in packs]
    return packets,dict(schema='arena-mlb-retrosheet-years-index-v1',dateBasis='venue-local-date',attribution=retro.ATTRIBUTION,observedAt=observed,years=manifest)
def write_module(path,packet):
    tmp=path.with_suffix('.tmp');tmp.write_text('export default '+json.dumps(packet,ensure_ascii=True,separators=(',',':'))+';\n');tmp.replace(path)
def main():
    p=argparse.ArgumentParser();p.add_argument('directory',type=pathlib.Path);p.add_argument('output',type=pathlib.Path);a=p.parse_args()
    packets,index=build(a.directory)
    for y,packet in packets.items():write_module(a.output/f'mlb-retrosheet-year-{y}.mjs',packet)
    write_module(a.output/'mlb-retrosheet-years-index.mjs',index)
    print(json.dumps({y:{p['kind']:p['count'] for p in ps} for y,ps in index['years'].items()}))
    print('VERIFIED older archive',sum(p['count'] for ps in index['years'].values() for p in ps),'games',sum(p['excluded'] for ps in index['years'].values() for p in ps),'excluded',sum(p['missingLineScores'] for ps in index['years'].values() for p in ps),'missing innings')
if __name__=='__main__':main()
