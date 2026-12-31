import csv,io,importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('retro',pathlib.Path(__file__).with_name('mlb-retrosheet-import.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def line(d='20260325',n='0',away='ANA',home='ATH',a='2',h='3',ai='000100010',hi='01000002x',completion='',forfeit=''):
    r=['']*161;r[0]=d;r[1]=n;r[3]=away;r[4]='AL';r[6]=home;r[7]='AL';r[9]=a;r[10]=h;r[13]=completion;r[14]=forfeit;r[19]=ai;r[20]=hi
    f=io.StringIO();csv.writer(f).writerow(r);return f.getvalue()
class RetroTests(unittest.TestCase):
    def test_local_date_scores_team_codes_and_innings(self):
        rows,excluded,missing=m.parse(line(),strict=False)
        self.assertEqual(rows[0],['2026-03-25','0','ATH','LAA',3,2,[0,1,0,0,0,0,0,2,None],[0,0,0,1,0,0,0,1,0],None]);self.assertEqual((excluded,missing),(0,0))
    def test_doubleheader_resume_and_multi_run_inning(self):
        r,_,_=m.parse(line(n='1',completion='20260326,PARK,1,1,20')+line(n='2'),strict=False)
        self.assertEqual(len(r),2);self.assertEqual(r[0][8],'2026-03-26')
        self.assertEqual(m.innings('010000(10)0x',11),[0,1,0,0,0,0,10,0,None])
    def test_no_fabrication(self):
        rows,e,missing=m.parse(line(ai='0')+line(n='1',a='3')+line(n='2',forfeit='H'),strict=False)
        self.assertEqual((len(rows),e,missing),(1,2,1));self.assertEqual(rows[0][6:8],[[],[]])
        for bad in [line(away='XXX'),line(d='20260231'),line()+line(),line(a=''),line(home='ANA')]:
            with self.assertRaises(ValueError):m.parse(bad,strict=False)
        with self.assertRaises(ValueError):m.parse(line())
if __name__=='__main__':unittest.main()
