"""Maintain full verified released score facts from the same CPBL archive download.
No network requests; keep original rows when a later release disputes or omits them.
"""
import datetime as dt, importlib.util,json,pathlib,re,zipfile
spec=importlib.util.spec_from_file_location('cpbl_history',pathlib.Path(__file__).with_name('cpbl-history-import.py'))
history=importlib.util.module_from_spec(spec);spec.loader.exec_module(history)
HEADER='export default '
def read(path):return json.loads(path.read_text().split(HEADER,1)[1].rstrip(';\n '))
def write(path,p):
    tmp=path.with_suffix('.tmp');tmp.write_text(HEADER+json.dumps(p,ensure_ascii=True,separators=(',',':'))+';\n');tmp.replace(path)
def known(meta,prior):
    year=meta['tag'][-4:]
    return prior.get('baselineFingerprint')==meta['fingerprint'] or prior.get('years',{}).get(year,{}).get('fingerprint')==meta['fingerprint']
def full_release(paths,meta,prior,base,observed):
    cutoff=dt.datetime.fromisoformat(observed.replace('Z','+00:00')).astimezone(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    year=int(meta['tag'][-4:]);y=str(year);rows=[];asset_reports=[];seen=set()
    expected={a['name']:a for a in meta['assetFacts']}
    if {p.name for p in paths}!=set(expected):raise ValueError('release assets differ')
    for path in paths:
        m=re.fullmatch(r'CPBL-'+y+r'-(Challenge-|TaiwanSeries-)?OpenData\.zip',path.name)
        if not m:raise ValueError('unexpected asset name')
        suffix=m[1] or '';kind=history.TYPES[suffix];ids=set();count=excluded=accepted=0
        with zipfile.ZipFile(path) as z:
            if len(z.infolist())>600 or sum(f.file_size for f in z.infolist())>120_000_000:raise ValueError('oversized archive')
            for f in z.infolist():
                m=re.fullmatch(r'CPBL-'+y+'-'+suffix+r'G(\d+)\.json',f.filename)
                if not m:continue
                if not 1<=f.file_size<=2_000_000:raise ValueError('oversized game')
                g=json.loads(z.read(f));seq=int(m[1]);key=(g.get('seasonId'),seq)
                if key in seen:raise ValueError('duplicate release identity')
                seen.add(key);ids.add(key[0]);count+=1
                try:r=history.row(g,year,kind,seq)
                except ValueError:excluded+=1;continue
                if r[3]>cutoff:excluded+=1;continue
                rows.append(r);accepted+=1
        if not 1<=count<=(500 if kind=='regular' else 9) or len(ids)!=1 or accepted==0:raise ValueError('empty or invalid released score facts')
        asset_reports.append(dict(name=path.name,kind=kind,sha256=expected[path.name]['digest'][7:],sourceRows=count,accepted=accepted,excluded=excluded))
    if not rows:raise ValueError('no accepted release facts')
    packet=prior.get('years',{}).get(y,{})
    # Baseline 2025/26 archive remains immutable. Equal identities must retain
    # the exact original date/team/score/innings, with conflicts counted.
    def key(r):return (r[0],r[1])
    base_rows={key(r):r for r in base['rows'] if r[3].startswith(y+'-')}
    past={key(r):r for r in packet.get('rows',[])}
    if set(base_rows)&set(past):raise ValueError('duplicate historical ledger')
    conflicts=added=0
    for r in rows:
        k=key(r)
        previous=base_rows.get(k) or past.get(k)
        if previous is not None:
            conflicts+=int(previous!=r);continue
        past[k]=r;added+=1
    data=dict(year=year,release=meta['tag'],source=meta['url'],fingerprint=meta['fingerprint'],observedAt=observed,assets=asset_reports,conflicts=conflicts,added=added,rows=sorted(past.values(),key=lambda r:(r[3],r[4] or '',r[0],r[1])))
    if len(data['rows'])>518:raise ValueError('year ledger too large')
    return {**prior,'years':{**prior.get('years',{}),y:data}}
