"""Read only two verified, small 2026 CPBL postseason ODC-By release archives."""
import hashlib, io, json, re, urllib.request, zipfile
from datetime import datetime, timezone
BASE="https://github.com/rebas-tw/rebas.tw-open-data/releases/download/v0.1.1-2026/"
FILES=[("CPBL-2026-Challenge-OpenData.zip","42cf814a4a4f4beef77e4a708b8a5ee92c43f3951bf542b513b31e8e17f486fa","challenge"),("CPBL-2026-TaiwanSeries-OpenData.zip","3391f3bd62e07d4e0f6857c446bac4bfd24099214ade59d771a58367fbd7d512","taiwan_series")]
rows=[]
for name,digest,kind in FILES:
    with urllib.request.urlopen(urllib.request.Request(BASE+name,headers={"User-Agent":"Arena-Pulse-CPBL-open-data/1"}),timeout=25) as response:
        data=response.read(250001)
    if len(data)>250000 or hashlib.sha256(data).hexdigest()!=digest:
        raise ValueError("Archive checksum or size mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files=[f for f in z.infolist() if re.search(r"-G\d+\.json$",f.filename,re.I)]
        if not 1<=len(files)<=12: raise ValueError("Unexpected per-game file count")
        for f in files:
            if f.file_size>1_500_000: raise ValueError("Too large archived game")
            obj=json.loads(z.read(f))
            # Source game table is top-level or the explicit game field.
            if isinstance(obj,dict) and "game" in obj: obj=obj["game"]
            if not isinstance(obj,dict): raise ValueError("Unexpected game structure")
            keys=("seasonId","season","seq","date","awayTeamId","awayTeam","awayScores","homeTeamId","homeTeam","homeScores")
            row={k:obj.get(k) for k in keys};row["type"]=kind
            rows.append(row)
print("CPBL_PACKET "+json.dumps({"source":"野球革命 rebas.tw 開放資料","release":"v0.1.1-2026","observedAt":datetime.now(timezone.utc).isoformat(),"raw":rows},ensure_ascii=False,separators=(',',':')))
