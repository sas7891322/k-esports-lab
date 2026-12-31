import importlib.util,pathlib,unittest
s=importlib.util.spec_from_file_location('history',pathlib.Path(__file__).with_name('cpbl-history-import.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def sample(**kw):
    return dict(seasonId='CPBL-2026-oB',season='中職2026年',seq=1,date='2026-03-25 18:35',homeTeamId='HCHks',homeTeam='中信兄弟',awayTeamId='LH4lt',awayTeam='台鋼雄鷹',homeScores=['1']+['0']*8,awayScores=['1']+['0']*8,**kw)
class HistoryTest(unittest.TestCase):
    def test_ties_and_exact_source_date(self):
        r=m.row(sample(),2026,'regular',1);self.assertEqual(r[3:9],['2026-03-25','18:35','ACN','AKP',1,1]);self.assertEqual(len(r[9]),9)
    def test_short_final_home_inning_only_if_leading(self):
        g=sample();g['homeScores']=['2']+['0']*7;self.assertEqual(m.row(g,2026,'regular',1)[7:9],[2,1]);g['homeScores']=['0']*8
        with self.assertRaises(ValueError):m.row(g,2026,'regular',1)
    def test_unmapped_identity_and_incomplete_score(self):
        g=sample();g['awayTeam']='';
        with self.assertRaises(RuntimeError):m.row(g,2026,'regular',1)
        g=sample();g['awayScores']=['0','']
        with self.assertRaises(ValueError):m.row(g,2026,'regular',1)
if __name__=='__main__':unittest.main()
