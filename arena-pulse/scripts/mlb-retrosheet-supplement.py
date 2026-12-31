#!/usr/bin/env python3
"""Import Retrosheet 2025 regular season and both years' four postseason rounds."""
import argparse,csv,datetime as dt,hashlib,importlib.util,io,json,pathlib,re,zipfile
spec=importlib.util.spec_from_file_location('retro',pathlib.Path(__file__).with_name('mlb-retrosheet-import.py'))
retro=importlib.util.module_from_spec(spec);spec.loader.exec_module(retro)
STAGES={'regular':('gl2025',2200,2500),'wildcard':('glwc',8,12),'division':('gldv',12,20),'league':('gllc',8,14),'world':('glws',4,7)}
ROOT='https://www.retrosheet.org/gamelogs/'
def read_zip(path,stem):
    if path.stat().st_size>8_000_000:raise ValueError('Oversized archive')
    data=path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        f=[m for m in z.infolist() if m.filename.upper()==stem.upper()+'.TXT']
        if len(f)!=1 or not 1<=f[0].file_size<=16_000_000:raise ValueError('Unexpected archive member: '+stem)
        raw=z.read(f[0]).decode('latin-1')
    return raw,hashlib.sha256(data).hexdigest()
def year_rows(raw,year):
    out=io.StringIO();writer=csv.writer(out)
    for row in csv.reader(io.StringIO(raw)):
        if not row or not any(row):continue
        if not re.fullmatch(r'\d{8}',row[0]):raise ValueError('Invalid date in archive')
        if row[0].startswith(str(year)):writer.writerow(row)
    return out.getvalue()
def build(directory):
    packs=[];seen=set()
    for kind,(stem,minimum,maximum) in STAGES.items():
        raw,sha=read_zip(directory/(stem+'.zip'),stem)
        for year in ([2025] if kind=='regular' else [2025,2026]):
            rows,excluded,missing=retro.parse(year_rows(raw,year),strict=kind=='regular',year=year)
            if not minimum<=len(rows)<=maximum:raise ValueError(f'Incomplete {year} {kind}: {len(rows)}')
            if kind!='regular' and any(not '09'<=r[0][5:7]<='11' for r in rows):raise ValueError('Invalid postseason date')
            for row in rows:
                key=tuple(row[:4])
                if key in seen:raise ValueError('Duplicate across postseason rounds')
                seen.add(key)
            packs.append(dict(season=year,kind=kind,source=ROOT+stem+'.zip',sha256=sha,excluded=excluded,missingLineScores=missing,rows=rows))
    return dict(schema='arena-mlb-retrosheet-supplement-v1',dateBasis='venue-local-date',attribution=retro.ATTRIBUTION,observedAt=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),packs=packs)
def main():
    p=argparse.ArgumentParser();p.add_argument('directory',type=pathlib.Path);p.add_argument('output',type=pathlib.Path);a=p.parse_args()
    packet=build(a.directory);tmp=a.output.with_suffix('.tmp');tmp.write_text('export default '+json.dumps(packet,ensure_ascii=True,separators=(',',':'))+';\n');tmp.replace(a.output)
    print(json.dumps([dict(season=p['season'],kind=p['kind'],rows=len(p['rows']),excluded=p['excluded'],missingLineScores=p['missingLineScores'],earliest=p['rows'][0][0],latest=p['rows'][-1][0],sha256=p['sha256']) for p in packet['packs']]))
if __name__=='__main__':main()
