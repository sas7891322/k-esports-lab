import csv,gzip,importlib.util,io,pathlib,unittest
s=importlib.util.spec_from_file_location('archive',pathlib.Path(__file__).with_name('lol-historical-years.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def fixture():
    fields=['game_id','date','league','year','game_number','side','team_id','team_name','opponent_team_name','result']
    f=io.StringIO();w=csv.writer(f);w.writerow(fields)
    for id,league in [('a','LMS'),('b','NA CS'),('c','EU LCS'),('d','WLDs'),('e','KeSPA')]:
        w.writerow([id,'2015-01-02T17:01:00',league,'2015','1','Blue','','Team A','Team B','TRUE'])
        w.writerow([id,'2015-01-02T17:01:00',league,'2015','1','Red','','Team B','Team A','TRUE' if id=='d' else 'FALSE'])
    return gzip.compress(f.getvalue().encode())
class Tests(unittest.TestCase):
    def test_historic_names_pairing_and_date(self):
        p=m.parse(fixture(),2015,strict=False)
        self.assertEqual(len(p['rows']),3);self.assertEqual(p['counts']['LMS'],1);self.assertEqual(p['counts']['EU LCS'],1);self.assertEqual(p['counts']['KeSPA Cup'],1);self.assertEqual(p['rows'][0][2],'2015-01-03');self.assertEqual(p['sourceGames'],4);self.assertEqual(p['rejected'],1);self.assertEqual(p['unselectedTeamRows'],2)
        with self.assertRaises(ValueError):m.parse(fixture(),2015)
        with self.assertRaises(ValueError):m.parse(fixture(),2014,strict=False)
if __name__=='__main__':unittest.main()
