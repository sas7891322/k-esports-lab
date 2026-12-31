#!/usr/bin/env python3
"""Import the published 2026 Retrosheet regular-season game log; local dates only."""
import argparse,csv,datetime as dt,hashlib,io,json,pathlib,re,zipfile
SOURCE='https://www.retrosheet.org/gamelogs/gl2026.zip'
ATTRIBUTION='The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".'
TEAMS=dict(zip('ARI ATH ATL BAL BOS CHN CHA CIN CLE COL DET HOU KCA ANA LAN MIA MIL MIN NYN NYA PHI PIT SDN SFN SEA SLN TBA TEX TOR WAS'.split(),'AZ ATH ATL BAL BOS CHC CWS CIN CLE COL DET HOU KC LAA LAD MIA MIL MIN NYM NYY PHI PIT SD SF SEA STL TB TEX TOR WSH'.split()))
# Historical club codes resolve to the same franchise; UI labels retain historical names.
TEAMS.update({'OAK':'ATH','FLO':'MIA'})
TEAMSET=set(TEAMS.values())
def date(raw,year=2026):
    if not re.fullmatch(str(year)+r'\d{4}',raw):raise ValueError('Unexpected source date')
    return dt.datetime.strptime(raw,'%Y%m%d').date().isoformat()
def score(raw):
    if not re.fullmatch(r'\d{1,2}',raw):raise ValueError('Missing or invalid score')
    return int(raw)
def innings(raw,total):
    if not raw or not re.fullmatch(r'(?:[0-9xX]|\([0-9]{1,2}\)){1,40}',raw):return []
    out=[None if x.lower()=='x' else int(x.strip('()')) for x in re.findall(r'[0-9xX]|\([0-9]{1,2}\)',raw)]
    if not 1<=len(out)<=40 or sum(x for x in out if x is not None)!=total:return []
    return out
def parse(raw,strict=True,year=2026):
    rows=[];seen=set();excluded=0;missing_lines=0
    for rec in csv.reader(io.StringIO(raw)):
        if not rec or not any(rec):continue
        if len(rec)!=161:raise ValueError('Unexpected game log field count')
        d=date(rec[0],year);num=rec[1];away=TEAMS.get(rec[3]);home=TEAMS.get(rec[6])
        if num not in ('0','1','2','3','A','B') or not home or not away or home==away or rec[4] not in ('AL','NL') or rec[7] not in ('AL','NL'):raise ValueError('Unknown or ambiguous team/game identity')
        key=(d,num,home,away)
        if key in seen:raise ValueError('Duplicate source game identity')
        seen.add(key)
        a,h=score(rec[9]),score(rec[10])
        # Skip explicitly forfeited, no-decision and unresolved tied games.
        if rec[14] or a==h:excluded+=1;continue
        completion=None
        if rec[13]:
            completion=date(rec[13].split(',')[0],year)
            if completion<d:raise ValueError('Completion before local game date')
        ai,hi=innings(rec[19],a),innings(rec[20],h)
        if not ai or not hi:ai,hi=[],[];missing_lines+=1
        rows.append([d,num,home,away,h,a,hi,ai,completion])
    if strict and (not ((850<=len(rows)<=950) if year==2020 else (2200<=len(rows)<=2500)) or len({t for r in rows for t in r[2:4]})!=30):raise ValueError('Incomplete or unexpected regular-season archive')
    rows.sort(key=lambda r:(r[0],r[1],r[2],r[3]))
    return rows,excluded,missing_lines
def load_zip(path):
    if path.stat().st_size>8*1024*1024:raise ValueError('Oversized zip')
    data=path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        members=[m for m in z.infolist() if m.filename.upper()=='GL2026.TXT']
        if len(members)!=1 or not 1<=members[0].file_size<=8*1024*1024:raise ValueError('Unexpected archive member')
        raw=z.read(members[0]).decode('latin-1')
    rows,excluded,missing=parse(raw)
    return dict(schema='arena-mlb-retrosheet-v1',season=2026,source=SOURCE,attribution=ATTRIBUTION,dateBasis='venue-local-date',observedAt=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z'),sha256=hashlib.sha256(data).hexdigest(),excluded=excluded,missingLineScores=missing,rows=rows)
def main():
    p=argparse.ArgumentParser();p.add_argument('zip',type=pathlib.Path);p.add_argument('output',type=pathlib.Path);a=p.parse_args()
    packet=load_zip(a.zip);tmp=a.output.with_suffix('.tmp');tmp.write_text(json.dumps(packet,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(a.output)
    print(json.dumps(dict(rows=len(packet['rows']),excluded=packet['excluded'],missingLineScores=packet['missingLineScores'],earliest=packet['rows'][0][0],latest=packet['rows'][-1][0],sha256=packet['sha256'])))
if __name__=='__main__':main()
