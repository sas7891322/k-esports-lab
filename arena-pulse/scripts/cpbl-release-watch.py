#!/usr/bin/env python3
"""Check the explicitly open Rebas archive's public release metadata, not a live API.
A new archive is a candidate only: do not label unvalidated data as scores.
"""
import argparse,hashlib,json,pathlib,re,subprocess
from datetime import datetime
ROOT=pathlib.Path(__file__).resolve().parent.parent
OUT=ROOT/'public/cpbl-release-data.mjs'
API='https://api.github.com/repos/rebas-tw/rebas.tw-open-data/releases/latest'
PREFIX='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'
def normalize(raw):
    tag=raw.get('tag_name','')
    if not re.fullmatch(r'v\d+\.\d+\.\d+-20\d\d',tag) or raw.get('draft') or raw.get('prerelease') or raw.get('html_url')!=PREFIX+tag:
        raise ValueError('Unexpected archive release')
    published=raw.get('published_at','')
    if not re.fullmatch(r'20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ',published):raise ValueError('Invalid publication time')
    datetime.fromisoformat(published.replace('Z','+00:00'))
    year=tag[-4:]
    asset_prefix='https://github.com/rebas-tw/rebas.tw-open-data/releases/download/'+tag+'/'
    facts=[]
    for a in raw.get('assets',[]):
        name=a.get('name','')
        if not re.fullmatch(r'CPBL-'+year+r'-(?:(?:Challenge|TaiwanSeries)-)?OpenData\.zip',name):continue
        if a.get('browser_download_url')!=asset_prefix+name or not isinstance(a.get('size'),int) or not 0<a['size']<=50_000_000:raise ValueError('Unexpected asset')
        digest=a.get('digest','');updated=a.get('updated_at','');asset_id=a.get('id')
        if not isinstance(digest,str) or not re.fullmatch(r'sha256:[0-9a-f]{64}',digest) or type(asset_id)!=int or asset_id<=0 or not isinstance(updated,str) or not re.fullmatch(r'20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ',updated):raise ValueError('Archive checksum metadata missing')
        datetime.fromisoformat(updated.replace('Z','+00:00'))
        facts.append(dict(name=name,size=a['size'],id=asset_id,updatedAt=updated,digest=digest))
    facts.sort(key=lambda a:a['name'])
    assets=[a['name'] for a in facts]
    if not assets or len(assets)!=len(set(assets)) or len({a['id'] for a in facts})!=len(facts):raise ValueError('Archive asset missing or duplicate')
    fingerprint=hashlib.sha256(json.dumps(dict(tag=tag,assetFacts=facts),sort_keys=True,separators=(',',':')).encode()).hexdigest()
    return {'schema':'arena-cpbl-release-v1','tag':tag,'publishedAt':published,'url':PREFIX+tag,'assets':assets,'assetFacts':facts,'fingerprint':fingerprint}
def release_version(tag):
    m=re.fullmatch(r'v(\d+)\.(\d+)\.(\d+)-(20\d\d)',tag)
    if not m:raise ValueError('Unexpected archive release')
    return tuple(map(int,(m[4],m[1],m[2],m[3])))
def validate_transition(old,packet):
    if old['publishedAt']>packet['publishedAt'] or release_version(old['tag'])>release_version(packet['tag']):
        raise ValueError('Release publication regressed')
    if old['tag']!=packet['tag']:return
    before={a['name']:a for a in old.get('assetFacts',[])}
    after={a['name']:a for a in packet['assetFacts']}
    # A partial same-tag response must not masquerade as a complete release
    # or advance the imported fingerprint. Newer versions may change assets.
    if not before.keys()<=after.keys():raise ValueError('Previously released asset missing')
    for name,a in before.items():
        b=after[name]
        if a['updatedAt']>b['updatedAt']:raise ValueError('Asset publication regressed')
        if a['updatedAt']==b['updatedAt'] and a!=b:raise ValueError('Conflicting asset metadata in same publication')
def main():
    p=argparse.ArgumentParser();p.add_argument('--input',type=pathlib.Path);p.add_argument('--output',type=pathlib.Path,default=OUT);a=p.parse_args()
    raw=json.loads(a.input.read_text() if a.input else subprocess.check_output(['curl','--fail','--silent','--show-error','--max-time','15','--max-filesize','300000','--proto','=https',API]))
    packet=normalize(raw)
    if a.output.exists():
        old=json.loads(a.output.read_text().split('export const cpblReleaseSnapshot=',1)[1].rstrip(';\n'))
        validate_transition(old,packet)
        if old==packet:print('CPBL open archive unchanged:',packet['tag']);return
    tmp=a.output.with_suffix('.tmp')
    tmp.write_text('// Public Rebas release metadata only; not a live scoreboard.\nexport const cpblReleaseSnapshot='+json.dumps(packet,ensure_ascii=False,separators=(',',':'))+';\n')
    tmp.replace(a.output);print('CPBL open archive candidate:',packet['tag'])
if __name__=='__main__':main()

