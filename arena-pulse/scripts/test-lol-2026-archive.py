import datetime as dt, importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location('archive',pathlib.Path(__file__).with_name('lol-2026-archive.py'))
archive=importlib.util.module_from_spec(spec);spec.loader.exec_module(archive)
OBSERVED=dt.datetime(2026,12,28,tzinfo=dt.timezone.utc)
def fixture():
    return [dict(id=f'chaincc:2026:{l}:{n}',league=l,date='2026-01-02',number=1,a='Team A',b='Team B',winner='a') for l in archive.LEAGUES[:8] for n in range(200)]
class Tests(unittest.TestCase):
    def test_facts(self):
        games=fixture();games.append({**games[0],'id':'chaincc:2026:extra','date':'2026-12-31'})
        p=archive.build(games,2,'a'*64,OBSERVED)
        self.assertEqual(len(p['rows']),1600);self.assertEqual(p['excluded'],1);self.assertEqual(p['sourceGames'],1603);self.assertEqual(p['counts']['LCK'],200)
    def test_invalid(self):
        g=fixture()
        with self.assertRaises(ValueError):archive.build([*g,g[0]],0,'a'*64,OBSERVED)
        with self.assertRaises(ValueError):archive.build(g[:200],0,'a'*64,OBSERVED)
if __name__=='__main__':unittest.main()
