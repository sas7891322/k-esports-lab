import importlib.util,json,pathlib,unittest
s=importlib.util.spec_from_file_location('archive',pathlib.Path(__file__).with_name('football-historical-results.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def manifest(matches):return json.dumps(dict(name='English Premier League 2010/11',matches=matches)).encode()
def fixture():
    matches=[dict(team1='Team '+str(i//20),team2='Opponent '+str(i%20),date='2010-08-14',round='Matchday 1',score={'ft':[2,1]}) for i in range(200)]
    matches[0]['score']=[0,0];matches[1]['score']={};matches[2]['status']='cancelled';matches[3]['score']={'ft':[False,0]};matches[4]['date']='2010-02-30';matches.append(dict(matches[5]));matches.append(dict(matches[6],score={'ft':[5,0]}))
    return matches
class Tests(unittest.TestCase):
    def test_scores_missing_and_conflicts(self):
        rows,info=m.parse(manifest(fixture()),2010,'en')
        self.assertIn(['en','2010-08-14','Team 0','Opponent 0',0,0,'Matchday 1'],rows)
        self.assertEqual(info['missing'],2);self.assertEqual(info['rejected'],4);self.assertEqual(info['duplicates'],1);self.assertEqual(info['count'],195)
        self.assertEqual(info['sourceRows'],202);self.assertEqual(info['expected'],380)
    def test_wrong_year(self):
        with self.assertRaises(ValueError):m.parse(manifest(fixture()),2011,'en')
if __name__=='__main__':unittest.main()
