import csv,importlib.util,io,pathlib,unittest
spec=importlib.util.spec_from_file_location('years',pathlib.Path(__file__).with_name('mlb-retrosheet-years.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class YearsTests(unittest.TestCase):
    def test_historic_aliases_and_coverage(self):
        r=['']*161;r[0]='20100405';r[1]='0';r[3]='OAK';r[4]='AL';r[6]='FLO';r[7]='NL';r[9]='2';r[10]='3';r[19]='000100010';r[20]='01000002x'
        f=io.StringIO();csv.writer(f).writerow(r)
        rows,e,missing=m.retro.parse(f.getvalue(),strict=False,year=2010)
        self.assertEqual(rows[0][2:4],['MIA','ATH']);self.assertEqual((e,missing),(0,0))
        self.assertEqual(m.bounds(2011,'wildcard'),(0,0));self.assertEqual(m.bounds(2019,'wildcard'),(2,2));self.assertEqual(m.bounds(2020,'wildcard'),(16,24));self.assertEqual(m.bounds(2020,'regular'),(850,950))
        result=m.partition(f.getvalue());self.assertEqual(len(result),15);self.assertTrue(result[2010]);self.assertEqual(result[2024],'')
if __name__=='__main__':unittest.main()
