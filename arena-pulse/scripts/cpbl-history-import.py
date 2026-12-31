#!/usr/bin/env python3
"""Import score facts only from pinned, ODC-By licensed 2025/26 release assets."""
import argparse, datetime as dt, hashlib, json, pathlib, re, subprocess, tempfile, zipfile
TAG='v0.1.1-2026'
BASE='https://github.com/rebas-tw/rebas.tw-open-data/releases/download/'+TAG+'/'
ASSETS={
 'CPBL-2025-Challenge-OpenData.zip':(79756,'215e82cf4cc8d3905744d90b13d72c351da68a14d6c72696770e20918e23b3a8'),
 'CPBL-2025-OpenData.zip':(7054265,'3b3289736082076ba825a2931cdd608ba0b9289308daf11a099969d8eb7718f2'),
 'CPBL-2025-TaiwanSeries-OpenData.zip':(97125,'206575210394d23fb3eb58099159ae4d61ea2c38845937080461b9d4e9fde64e'),
 'CPBL-2026-Challenge-OpenData.zip':(76756,'42cf814a4a4f4beef77e4a708b8a5ee92c43f3951bf542b513b31e8e17f486fa'),
 'CPBL-2026-OpenData.zip':(7048765,'5bd4de811edf9623460faf3c605866ec9ff02b1fa6fe8c69a31228a8ad0736b6'),
 'CPBL-2026-TaiwanSeries-OpenData.zip':(110176,'3391f3bd62e07d4e0f6857c446bac4bfd24099214ade59d771a58367fbd7d512')}
TEAM={'LH4lt':('台鋼雄鷹','AKP'),'TPKQm':('富邦悍將','AEO'),'1zODE':('樂天桃猿','AJL'),'HCHks':('中信兄弟','ACN'),'hThSB':('統一7-ELEVEn獅','ADD'),'0MJKt':('味全龍','AAA')}
TYPES={'':'regular','Challenge-':'challenge','TaiwanSeries-':'taiwan_series'}
LABELS={'regular':'','challenge':'-季後挑戰賽','taiwan_series':'-台灣大賽'}
def lines(v, home=False):
    if not isinstance(v,list) or not 8<=len(v)<=40:raise ValueError('invalid inning count')
    out=[]
    for i,x in enumerate(v):
        if isinstance(x,str) and re.fullmatch(r'0|[1-9][0-9]?',x):out.append(int(x))
        elif home and i==len(v)-1 and x in ('X','x'):out.append(None)
        else:raise ValueError('incomplete line score')
    return out

def runs(v):return sum(x for x in v if x is not None)

def row(g,year,kind,seq):
    if (not isinstance(g,dict) or not re.fullmatch(r'CPBL-'+str(year)+r'-[A-Za-z0-9]{1,12}',g.get('seasonId','')) or type(g.get('seq')) is not int or g['seq']!=seq or g.get('season')!='中職'+str(year)+'年'+LABELS[kind] or not 1<=seq<=(500 if kind=='regular' else 9)):raise RuntimeError('archive identity mismatch')
    if year==2026 and g['seasonId']!={'regular':'CPBL-2026-oB','challenge':'CPBL-2026-YQ','taiwan_series':'CPBL-2026-LU'}[kind]:raise RuntimeError('unrecognized 2026 season identity')
    codes=[]
    for side in ('home','away'):
        t=TEAM.get(g.get(side+'TeamId'))
        if not t or t[0]!=g.get(side+'Team'):raise RuntimeError('unknown team identity')
        codes.append(t[1])
    if codes[0]==codes[1]:raise RuntimeError('duplicate teams')
    value=g.get('date',''); date=dt.datetime.strptime(value,'%Y-%m-%d %H:%M' if ' ' in value else '%Y-%m-%d')
    if date.year!=year or date.strftime('%Y-%m-%d'+(' %H:%M' if ' ' in value else ''))!=value:raise RuntimeError('invalid historical date')
    a=lines(g.get('awayScores'));h=lines(g.get('homeScores'),True)
    if len(a)<9 or len(h)>len(a) or len(a)-len(h)>1 or ((len(h)<len(a) or h[-1] is None) and runs(h)<=runs(a)):raise ValueError('score completeness uncertain')
    return [g['seasonId'],seq,kind,value[:10],value[11:] or None,*codes,runs(h),runs(a),h,a]

def parse_asset(path):
    name=path.name; match=re.fullmatch(r'CPBL-(2025|2026)-(Challenge-|TaiwanSeries-)?OpenData\.zip',name)
    if not match or name not in ASSETS:raise RuntimeError('unexpected archive')
    year=int(match[1]);suffix=match[2] or '';kind=TYPES[suffix];count=0;rejected=0;rows=[];keys=set();series=set()
    size,digest=ASSETS[name]
    if path.stat().st_size!=size or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:raise RuntimeError('archive checksum mismatch')
    with zipfile.ZipFile(path) as z:
        if len(z.infolist())>600 or sum(f.file_size for f in z.infolist())>120_000_000:raise RuntimeError('oversized archive')
        for f in z.infolist():
            m=re.fullmatch(r'CPBL-'+str(year)+'-'+suffix+r'G(\d+)\.json',f.filename)
            if not m:continue
            if not 1<=f.file_size<=2_000_000:raise RuntimeError('oversized game record')
            g=json.loads(z.read(f));seq=int(m[1]);key=(g.get('seasonId'),seq)
            if key in keys:raise RuntimeError('duplicate game identity')
            keys.add(key);series.add(key[0]);count+=1
            try:rows.append(row(g,year,kind,seq))
            except ValueError:rejected+=1
    if len(series)!=1 or not (340<=count<=400 if kind=='regular' else 1<=count<=9) or len(rows)<(300 if kind=='regular' else 1):raise RuntimeError('unexpected source coverage: '+name+' '+str(count)+' valid '+str(len(rows)))
    return rows,dict(name=name,sha256=digest,year=year,kind=kind,sourceRows=count,accepted=len(rows),excluded=rejected)

def build(folder):
    rows=[];facts=[];keys=set()
    for name in ASSETS:
        data,fact=parse_asset(folder/name);facts.append(fact)
        for r in data:
            key=(r[0],r[1])
            if key in keys:raise RuntimeError('duplicate across archives')
            keys.add(key);rows.append(r)
    rows.sort(key=lambda a:(a[3],a[4] or '',a[0],a[1]))
    return dict(schema='arena-cpbl-history-v1',release=TAG,source='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+TAG,license='ODC-By 1.0',observedAt=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),assets=facts,rows=rows)

def main():
    p=argparse.ArgumentParser();p.add_argument('--archives',type=pathlib.Path);p.add_argument('output',type=pathlib.Path);a=p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder=a.archives or pathlib.Path(tmp)
        if not a.archives:
            for name,(size,_) in ASSETS.items():subprocess.run(['curl','--fail','--silent','--show-error','--location','--max-time','45','--max-filesize',str(size),'--proto','=https','--proto-redir','=https','--output',str(folder/name),BASE+name],check=True)
        packet=build(folder)
    data=json.dumps(packet,ensure_ascii=True,separators=(',',':'))
    # Static module, same-origin, never changes existing live/feed packet.
    tmp=a.output.with_suffix('.tmp');tmp.write_text('export default '+data+';\n');tmp.replace(a.output)
    print(json.dumps({'assets':packet['assets'],'rows':len(packet['rows']),'ties':sum(r[7]==r[8] for r in packet['rows'])}))
if __name__=='__main__':main()
