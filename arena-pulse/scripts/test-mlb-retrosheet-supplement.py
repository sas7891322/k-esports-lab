import csv,importlib.util,io,pathlib,tempfile,unittest,zipfile
spec=importlib.util.spec_from_file_location('extra',pathlib.Path(__file__).with_name('mlb-retrosheet-supplement.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(d):
    r=['']*161;r[0]=d;r[1]='0';r[3]='ANA';r[4]='AL';r[6]='ATH';r[7]='AL';r[9]='2';r[10]='3';r[19]='000100010';r[20]='01000002x';return r
class ExtraTests(unittest.TestCase):
    def test_year_filter(self):
        f=io.StringIO();csv.writer(f).writerows([row('19951001'),row('20251001'),row('20261001')])
        r,e,miss=m.retro.parse(m.year_rows(f.getvalue(),2025),strict=False,year=2025)
        self.assertEqual(len(r),1);self.assertEqual(r[0][0],'2025-10-01');self.assertEqual((e,miss),(0,0))
        with self.assertRaises(ValueError):m.retro.parse(m.year_rows(f.getvalue(),2025),strict=False,year=2026)
    def test_exact_member(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=pathlib.Path(tmp)/'glwc.zip'
            with zipfile.ZipFile(p,'w') as z:z.writestr('wrong.txt','no')
            with self.assertRaises(ValueError):m.read_zip(p,'glwc')
if __name__=='__main__':unittest.main()
