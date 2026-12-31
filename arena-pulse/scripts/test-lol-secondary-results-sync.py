import importlib.util,pathlib,unittest
p=pathlib.Path(__file__).with_name('lol-secondary-results-sync.py')
spec=importlib.util.spec_from_file_location('result',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
CHECK='2026-12-28T01:00:00+00:00'
ROW='<div class="mr" data-m="ad8cdb3e627140464076b623ad8b111b" data-ev="world-championship-2026" data-ts="1794685500"><span><time datetime="2026-11-14T19:45:00+00:00">Nov 14</time></span><span class="t1 w"><a>Bilibili Gaming</a></span><span class="sc"><b class="w">3</b><i>:</i><b>1</b></span><span class="t2"><a>Gen.G Esports</a></span></div>'
def page(rows):return '<h1>LoL Esports results and VODs</h1>'+rows+'<footer class="ef">Match data from Liquipedia, licensed under CC BY-SA 3.0</footer>'
def parsed(row=ROW):return m.parse(page(row),CHECK,'2026-11-01')
def fixture():
 return dict(id='trix:900269',league='Worlds',a='Gen.G Esports',b='Bilibili Gaming',startUtc='2026-11-14T19:45:00Z',date='2026-11-15',time='03:45',bestOf=5,sourceUrl='https://trixcity.lol/event/worlds#m900269',status='scheduled')
class Tests(unittest.TestCase):
 def test_real_shape_and_taipei(self):
  r=parsed()[0];self.assertEqual((r['aScore'],r['bScore'],r['localDate'],r['localTime']),(3,1,'2026-11-15','03:45'))
  self.assertEqual(m.parse(page(ROW),CHECK,'2026-12-01'),[])
 def test_no_guesses(self):
  for row in [ROW.replace('3</b>','1</b>'),ROW.replace('t1 w','t1'),ROW.replace('<b class="w">3','<b>3'),ROW.replace('world-championship-2026','lck-academy-2026')]:
   self.assertEqual(parsed(row),[])
  for html in [page(ROW+ROW),page(ROW.replace('1794685500','1794685501')),ROW]:
   with self.assertRaises(ValueError):m.parse(html,CHECK,'2026-11-01')
 def test_exact_fixture_and_preserve_when_outage(self):
  p=fixture();r=parsed()[0];saved=m.build({},[r],[p],CHECK);self.assertEqual(saved['results'][0]['link']['id'],p['id'])
  stale=m.build(saved,[],[],CHECK,False);self.assertEqual(stale['results'],saved['results']);self.assertEqual(stale['state'],'unavailable')
  for f in [{**p,'startUtc':'2026-11-14T19:00:00Z'},{**p,'bestOf':3},{**p,'status':'live','aScore':2,'bScore':1}]:
   self.assertIsNone(m.exact_link(r,[f]))
 def test_correction_records_and_invalid_correction_preserved(self):
  r=parsed()[0];saved=m.build({},[r],[fixture()],CHECK);correct={**r,'bScore':2}
  updated=m.build(saved,[correct],[],CHECK);self.assertEqual(updated['results'][0]['scoreRevisions'][0]['score'],[3,1])
  bad=m.build(updated,[{**correct,'aScore':4}],[],CHECK);self.assertEqual(bad['results'],updated['results'])
 def test_supplemental_fixture_exact_link_and_primary_precedence(self):
  r=parsed()[0];p=fixture();ess={**p,'id':r['id'],'sourceUrl':r['sourceUrl']}
  saved=m.build({},[r],[],CHECK,True,[ess])
  self.assertEqual(saved['results'][0]['link']['id'],r['id'])
  self.assertEqual(m.build(saved,[],[p],CHECK,False,[ess])['results'][0]['link']['id'],p['id'])
  self.assertIsNone(m.exact_secondary_link(r,[],[{**ess,'bestOf':3}]))
  self.assertIsNone(m.exact_secondary_link(r,[{**p,'startUtc':'2026-11-14T20:00:00Z'}],[ess]))
 def test_quarantined_result_identity_retained_without_promotion(self):
  r=parsed()[0];saved=m.build({},[r],[fixture()],CHECK)
  conflict={**r,'a':'Different team'}
  next=m.build(saved,[conflict],[fixture()],CHECK)
  self.assertEqual(next['results'],saved['results'])
  self.assertIn(r['id'],next['quarantinedResultIds'])
  self.assertIn(r['id'],m.build(next,[r],[fixture()],CHECK)['quarantinedResultIds'])
  q=m.build({},[r],[fixture()],CHECK,True,[],[r['id']])
  self.assertIsNone(q['results'][0].get('link'))
  self.assertIn(r['id'],q['quarantinedResultIds'])
 def test_disputed_link_stays_blocked_when_primary_later_disappears(self):
  r=parsed()[0];p=fixture();saved=m.build({},[r],[p],CHECK)
  disputed={**p,'status':'unconfirmed','lastLiveScore':[2,1]}
  self.assertIsNone(m.exact_link(r,[disputed]))
  blocked=m.build(saved,[],[disputed],CHECK,False)
  self.assertTrue(blocked['results'][0]['linkBlocked'])
  absent=m.build(blocked,[],[],CHECK,False)
  self.assertTrue(absent['results'][0]['linkBlocked'])
  fixed=m.build(absent,[{**r,'bScore':2}],[disputed],CHECK)
  self.assertNotIn('linkBlocked',fixed['results'][0])
  self.assertEqual(fixed['results'][0]['link']['id'],p['id'])
if __name__=='__main__':unittest.main()
