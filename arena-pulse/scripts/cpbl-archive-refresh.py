#!/usr/bin/env python3
"""Refresh released ODC-By CPBL archives; never scrape the live site or assume live scores."""
import argparse,datetime as dt,hashlib,json,pathlib,re,subprocess,tempfile,zipfile,importlib.util
ROOT=pathlib.Path(__file__).resolve().parent.parent
DATA=ROOT/'public/baseball-cpbl-source-data.mjs'
META=ROOT/'public/cpbl-release-data.mjs'
MAINTAINED=ROOT/'public/cpbl-history-maintained-data.mjs'
BASE=ROOT/'public/cpbl-history-data.mjs'
spec=importlib.util.spec_from_file_location('maintenance',pathlib.Path(__file__).with_name('cpbl-history-maintenance.py'))
maintenance=importlib.util.module_from_spec(spec);spec.loader.exec_module(maintenance)
SOURCE='野球革命 rebas.tw 開放資料'
TYPES={'':'regular','Challenge-':'challenge','TaiwanSeries-':'taiwan_series'}
LABELS={'regular':'','challenge':'-季後挑戰賽','taiwan_series':'-台灣大賽'}
def read_export(path,name):
    return json.loads(path.read_text().split('export const '+name+'=',1)[1].rstrip(';\n '))
def selected_rows(paths,year,retained_ids=()):
    rows=[];identities=set()
    for path in paths:
        filename=re.fullmatch(r'CPBL-'+str(year)+r'-(Challenge-|TaiwanSeries-)?OpenData\.zip',path.name)
        if not filename:raise ValueError('unexpected release asset name')
        suffix=filename[1] or '';kind=TYPES[suffix];series=set()
        with zipfile.ZipFile(path) as z:
            if len(z.infolist())>600 or sum(f.file_size for f in z.infolist())>100_000_000:raise ValueError('oversized release archive')
            matches=0
            for f in z.infolist():
                m=re.fullmatch(r'CPBL-'+str(year)+'-'+suffix+r'G(\d+)\.json',f.filename)
                if not m:continue
                if f.file_size>2_000_000:raise ValueError('oversized game file')
                g=json.loads(z.read(f))
                if not isinstance(g,dict) or not re.fullmatch(r'CPBL-'+str(year)+r'-[A-Za-z0-9]{1,12}',g.get('seasonId','')) or g.get('seq')!=int(m[1]) or g.get('season')!='中職'+str(year)+'年'+LABELS[kind]:raise ValueError('archive identity mismatch')
                date=dt.datetime.strptime(g['date'],'%Y-%m-%d %H:%M')
                if date.year!=year:raise ValueError('archive date outside release year')
                key=(g['seasonId'],g['seq'])
                if key in identities:raise ValueError('duplicate archive game identity')
                identities.add(key);series.add(g['seasonId']);matches+=1
                # No player/PA information is published by this importer.
                rows.append({**{k:g[k] for k in ('seasonId','seq','date','homeTeamId','homeTeam','awayTeamId','awayTeam','homeScores','awayScores')},'type':kind})
            if not matches or len(series)!=1:raise ValueError('no games or mixed season identity')
    if not rows:raise ValueError('empty release')
    latest=max(r['date'][:10] for r in rows);start=(dt.date.fromisoformat(latest)-dt.timedelta(days=13)).isoformat()
    return sorted((r for r in rows if start<=r['date'][:10]<=latest or 'rebas-cpbl:'+r['seasonId']+':'+str(r['seq']) in retained_ids),key=lambda r:(r['date'],r['seasonId'],r['seq']))
def verify_asset(path,metadata):
    if path.stat().st_size!=metadata['size']:raise ValueError('Archive size mismatch')
    with path.open('rb') as f:actual='sha256:'+hashlib.file_digest(f,'sha256').hexdigest()
    if actual!=metadata['digest']:raise ValueError('Archive checksum mismatch')
def already_imported(prior,meta):
    return prior.get('release')==meta.get('tag') and bool(meta.get('fingerprint')) and prior.get('archiveFingerprint')==meta['fingerprint']
def main():
    p=argparse.ArgumentParser();p.add_argument('--archives',type=pathlib.Path);p.add_argument('--force',action='store_true');p.add_argument('--output',type=pathlib.Path,default=DATA);a=p.parse_args()
    meta=read_export(META,'cpblReleaseSnapshot');prior=read_export(a.output,'cpblSourcePacket')
    tag=meta.get('tag','');m=re.fullmatch(r'v\d+\.\d+\.\d+-(20\d\d)',tag)
    if not m or meta.get('url')!='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+tag:raise ValueError('invalid release metadata')
    facts=meta.get('assetFacts',[])
    fingerprint=hashlib.sha256(json.dumps(dict(tag=tag,assetFacts=facts),sort_keys=True,separators=(',',':')).encode()).hexdigest()
    if not facts or fingerprint!=meta.get('fingerprint') or [f['name'] for f in facts]!=meta['assets']:raise ValueError('Archive verification metadata missing')
    ledger=maintenance.read(MAINTAINED)
    if already_imported(prior,meta) and maintenance.known(meta,ledger) and not a.force:print('CPBL release and asset checksums already imported; no downloads');return
    by_name={f['name']:f for f in facts}
    with tempfile.TemporaryDirectory() as tmp:
        paths=[]
        for asset in meta['assets']:
            if not re.fullmatch(r'CPBL-'+m[1]+r'-(?:(?:Challenge|TaiwanSeries)-)?OpenData\.zip',asset):raise ValueError('unexpected release asset')
            target=(a.archives or pathlib.Path(tmp))/asset
            if not a.archives:
                url='https://github.com/rebas-tw/rebas.tw-open-data/releases/download/'+tag+'/'+asset
                subprocess.run(['curl','--fail','--silent','--show-error','--location','--max-time','35','--max-filesize','20000000','--proto','=https','--proto-redir','=https','--output',str(target),url],check=True)
            verify_asset(target,by_name[asset]);paths.append(target)
        observed=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
        updated=ledger if maintenance.known(meta,ledger) else maintenance.full_release(paths,meta,ledger,maintenance.read(BASE),observed)
        if updated!=ledger:
            maintenance.write(MAINTAINED,updated)
            print('CPBL historical release maintained:',m[1],len(updated['years'][m[1]]['rows']),'additional retained score facts')
        retained_ids={g['id'] for g in prior['games'] if g['season']==int(m[1])}
        rows=selected_rows(paths,int(m[1]),retained_ids);raw=pathlib.Path(tmp)/'raw.json'
        raw.write_text(json.dumps(dict(source=SOURCE,release=tag,archiveFingerprint=fingerprint,observedAt=dt.datetime.now(dt.timezone.utc).isoformat(),raw=rows),ensure_ascii=False))
        print('CPBL released recent-window rows:',len(rows))
        subprocess.run(['node',str(ROOT/'scripts/cpbl-archive-import.mjs'),str(raw),str(a.output)],check=True)
if __name__=='__main__':main()

