import datetime as dt, importlib.util, pathlib, unittest
p=pathlib.Path(__file__).with_name('lol-secondary-sync.py')
spec=importlib.util.spec_from_file_location('secondary',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
CHECK='2026-12-27T17:00:00+00:00'
ROW='<div class="mr" data-m="1b3d3d73e36a306367f49e8755e628c5" data-ev="lec-2027-winter" data-ts="1800028800"><span><time datetime="2027-01-15T16:00:00+00:00">Jan 15</time></span><span class="t1"><a><img src="logo"><span>Team Vitality</span></a></span><span class="sc"><span>Bo3</span></span><span class="t2"><a><span>GIANTX</span></a></span></div>'
def page(rows):return '<h1>LEC</h1>'+rows+'<footer class="ef">Match data from Liquipedia, licensed under CC BY-SA 3.0</footer>'
class SecondaryTests(unittest.TestCase):
 def test_explicit_utc(self):
  r=m.parse(page(ROW),'LEC',CHECK)[0]
  self.assertEqual((r['date'],r['time'],r['bestOf']),('2027-01-16','00:00',3))
  self.assertIsNone(r['aScore']);self.assertIsNone(r['currentGame'])
 def test_fail_closed(self):
  for html in [page(ROW+ROW),page(ROW.replace('1800028800','1800028801')),page(ROW.replace('lec-2027-winter','other')),ROW]:
   with self.assertRaises(ValueError):m.parse(html,'LEC',CHECK)
 def test_no_fake_scores(self):
  for x in ['2-0','LIVE','Bo2']:
   self.assertEqual(m.parse(page(ROW.replace('Bo3',x)),'LEC',CHECK),[])
  self.assertEqual(m.parse(page(ROW),'LEC','2027-01-16T00:00:00+00:00'),[])
 def test_unavailable_preserves_previous(self):
  original=m.build({},CHECK,lambda k:page(ROW if k=='LEC' else ''))
  self.assertEqual(len(original['regions']['LEC']['matches']),1)
  after=m.build(original,CHECK,lambda k:page(''))
  self.assertEqual(after['regions']['LEC']['state'],'unavailable')
  self.assertEqual(after['regions']['LEC']['matches'],original['regions']['LEC']['matches'])
 def test_catalogue_discovery(self):
  links='<a href="https://esportsschedule.com/league-of-legends/events/lck-2027-split-2/">LCK</a><a href="/league-of-legends/events/lec-2027-summer/">LEC</a><a href="https://unsafe.test/league-of-legends/events/lpl-2027-summer/">Other</a><a href="/league-of-legends/events/lck-2026-summer/">Old</a>'
  self.assertEqual(m.discovered_events(page(links),{},CHECK),['lck-2027-split-2','lec-2027-summer'])
  with self.assertRaises(ValueError):m.discovered_events(links,{},CHECK)
 def test_extra_event_only_with_explicit_identity(self):
  extra='lec-2027-summer'
  row=ROW.replace('lec-2027-winter',extra)
  got=m.build({},CHECK,lambda _:page(''),[extra],lambda _:page(row))
  self.assertEqual(got['regions']['LEC']['matches'][0]['sourceUrl'],m.BASE+'events/'+extra+'/')
  with self.assertRaises(ValueError):m.parse(page(row),'LCK',CHECK,expected_event=extra)
 def test_remember_unconfirmed_pages_and_retry_without_catalogue(self):
  ev='lec-2027-winter-playoffs'
  got=m.build({},CHECK,lambda _:page(''),[ev],lambda _:page(''))
  self.assertEqual(got['knownEventSlugs'],[ev])
  self.assertEqual(m.selected_events(got,CHECK),[ev])
  self.assertEqual(m.build(got,CHECK,lambda _:page(''))['knownEventSlugs'],[ev])
 def test_bounded_rotation_preserves_active_event(self):
  active='lec-2027-winter-playoffs'
  row=ROW.replace('lec-2027-winter',active)
  got=m.build({},CHECK,lambda _:page(''),[active],lambda _:page(row))
  pending=['lck-2027-split-2','lpl-2027-summer','lcs-2027-spring','pcs-2027-split-2','vcs-2027-summer','ljl-2027-split-2','cblol-2027-split-2','worlds-2027']
  got['knownEventSlugs']=m.remembered_events(got,[*pending,'invalid-slug'])
  seen=set()
  for day in range(len(pending)):
   checked=(dt.datetime.fromisoformat(CHECK)+dt.timedelta(days=day)).isoformat()
   selected=m.selected_events(got,checked)
   self.assertEqual(selected[0],active);self.assertLessEqual(len(selected),m.MAX_DISCOVERED)
   seen.update(selected[1:])
  self.assertEqual(seen,set(pending))
 def test_elapsed_fixture_saved_as_evidence(self):
  first=m.build({},CHECK,lambda k:page(ROW if k=='LEC' else ''))
  later='2027-01-16T00:00:00+00:00'
  second=m.build(first,later,lambda k:page(ROW if k=='LEC' else ''))
  self.assertEqual(second['regions']['LEC']['matches'],[])
  self.assertEqual(second['fixtureLedger'][0]['id'],first['regions']['LEC']['matches'][0]['id'])
  self.assertEqual(second['fixtureLedger'][0]['status'],'scheduled')
 def test_partial_event_failure_keeps_good_base_fixture_only(self):
  ev='lec-2027-summer';second=ROW.replace('lec-2027-winter',ev).replace('1b3d3d73e36a306367f49e8755e628c5','00000000000000000000000000000001')
  old=m.build({},CHECK,lambda k:page(ROW if k=='LEC' else ''),[ev],lambda _:page(second))
  def fail(_):raise OSError('unavailable')
  out=m.build(old,CHECK,lambda k:page(ROW if k=='LEC' else ''),[ev],fail)
  lec=out['regions']['LEC'];self.assertEqual(lec['state'],'partial')
  self.assertEqual(len(lec['matches']),1);self.assertEqual(len(lec['retainedMatches']),1)
  self.assertEqual(lec['confirmedSourceUrls'],[m.URLS['LEC']])
  self.assertEqual(len(out['fixtureLedger']),2)
 def test_international_page_only_when_explicitly_discovered(self):
  ev='first-stand-2027'
  row=ROW.replace('lec-2027-winter',ev)
  out=m.build({},CHECK,lambda _:page(''),[ev],lambda _:page(row))
  self.assertEqual(out['regions']['First Stand']['matches'][0]['league'],'First Stand')
  self.assertEqual(m.discovered_events(page('<a href="/league-of-legends/events/world-championship-2027/">Worlds</a>'),{},CHECK),['world-championship-2027'])
 def test_discover_related_links_without_extra_requests(self):
  ev='lpl-2027-spring-placements'
  related='<a href="/league-of-legends/events/'+ev+'/">Published event</a>'
  bad='<a href="https://unsafe.test/league-of-legends/events/lpl-2027-regional-finals/">Not trusted</a>'
  got=m.build({},CHECK,lambda k:page(related+bad if k=='LPL' else ''))
  self.assertEqual(got['knownEventSlugs'],[ev])
  self.assertEqual(m.selected_events(got,CHECK),[ev])
  self.assertEqual(m.event_league('pcs-2027-split-1-seeding'),'PCS')
  self.assertEqual(m.event_league('lcp-2027-season-1-play-ins'),'LCP')
  self.assertIsNone(m.event_league('lpl-2027-academy'))
 def test_more_active_events_than_budget_rotates_and_retains_deferred_evidence(self):
  events=['lec-2027-winter-playoffs','lck-2027-split-1','lpl-2027-spring-placements','lcs-2027-spring','pcs-2027-split-1-seeding','vcs-2027-spring-playoffs','worlds-2027']
  def row_for(e):
   return ROW.replace('lec-2027-winter',e).replace('1b3d3d73e36a306367f49e8755e628c5',format(events.index(e)+1,'032x'))
  old=m.build({},CHECK,lambda _:page(''),events,lambda e:page(row_for(e)))
  candidate='first-stand-2027';old['knownEventSlugs']=m.remembered_events(old,[candidate])
  chosen=m.selected_events(old,CHECK)
  self.assertEqual(len(chosen),m.MAX_DISCOVERED)
  self.assertIn(candidate,chosen)
  got=m.build(old,CHECK,lambda _:page(''),chosen,lambda e:page(row_for(e) if e in events else ''))
  self.assertEqual(len(got['fixtureLedger']),len(events))
  for e in set(events)-set(chosen):
   region=got['regions'][m.event_league(e)]
   self.assertIn(region['state'],('partial','unavailable'))
   self.assertTrue(any(x['sourceUrl']==m.BASE+'events/'+e+'/' for x in [*region.get('retainedMatches',[]),*region.get('matches',[])]))
  used=set()
  for day in range(len(events)):
   checked=(dt.datetime.fromisoformat(CHECK)+dt.timedelta(days=day)).isoformat()
   used.update(m.selected_events(old,checked))
  self.assertEqual(used,set(events+[candidate]))
if __name__=='__main__':unittest.main()

