import importlib.util,json,pathlib,tempfile,unittest,zipfile,hashlib
spec=importlib.util.spec_from_file_location('maintenance',pathlib.Path(__file__).with_name('cpbl-history-maintenance.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def game(seq,date,hs='2',as_='1'):
    return dict(seasonId='CPBL-2027-ABC',season='中職2027年',seq=seq,date=date,homeTeamId='HCHks',homeTeam='中信兄弟',awayTeamId='LH4lt',awayTeam='台鋼雄鷹',homeScores=[hs]+['0']*8,awayScores=[as_]+['0']*8)
def build(folder,rows,tag):
    p=folder/'CPBL-2027-OpenData.zip'
    with zipfile.ZipFile(p,'w') as z:
        for g in rows:z.writestr('CPBL-2027-G'+str(g['seq'])+'.json',json.dumps(g))
    digest=hashlib.sha256(p.read_bytes()).hexdigest()
    meta=dict(tag=tag,url='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+tag,fingerprint=digest,assetFacts=[dict(name=p.name,digest='sha256:'+digest)])
    return p,meta
class MaintenanceTest(unittest.TestCase):
    def test_full_release_nonrolling_and_conflicting_revision_retained(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=pathlib.Path(tmp);prior=dict(schema='arena-cpbl-maintained-v1',baselineFingerprint='a'*64,years={})
            a=game(1,'2027-03-27 18:35');b=game(2,'2027-08-20 18:35','1','1')
            p,meta=build(folder,[a,b],'v1.0.0-2027')
            first=m.full_release([p],meta,prior,dict(rows=[]),'2027-12-01T00:00:00Z');y=first['years']['2027']
            self.assertEqual(len(y['rows']),2);self.assertEqual(y['rows'][1][7:9],[1,1]);self.assertTrue(m.known(meta,first))
            correction=game(1,'2027-03-27 18:35','3');c=game(3,'2027-10-01 17:05')
            p,meta2=build(folder,[correction,c],'v1.0.1-2027')
            second=m.full_release([p],meta2,first,dict(rows=[]),'2027-12-02T00:00:00Z')['years']['2027']
            self.assertEqual(len(second['rows']),3);self.assertEqual(second['rows'][0][7:9],[2,1]);self.assertEqual(second['conflicts'],1);self.assertEqual(second['added'],1)
            # Existing baseline result cannot be copied into the maintenance ledger.
            p,meta3=build(folder,[a],'v1.0.2-2027')
            baseline=m.full_release([p],meta3,prior,dict(rows=[y['rows'][0]]),'2027-12-03T00:00:00Z')
            self.assertEqual(baseline['years']['2027']['rows'],[])
    def test_duplicate_game_aborts(self):
        with tempfile.TemporaryDirectory() as tmp:
            a=game(1,'2027-03-27 18:35');p,meta=build(pathlib.Path(tmp),[a,a],'v1.0.0-2027')
            with self.assertRaises(ValueError):m.full_release([p],meta,dict(years={}),dict(rows=[]),'2027-12-01T00:00:00Z')
if __name__=='__main__':unittest.main()
