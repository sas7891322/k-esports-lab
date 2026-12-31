"""Synthetic transition tests: not provider observations."""
import importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location('sync',pathlib.Path(__file__).with_name('lol-series-sync.py'))
sync=importlib.util.module_from_spec(spec);spec.loader.exec_module(sync)
UP={'team_a':'Team A','team_b':'Team B','league':'LEC','datetime_utc':'2027-01-15T16:00Z','best_of':3,'url':'https://trixcity.lol/event/lec-2027-winter#m123'}
RESULT={'team_a':'Team B','team_b':'Team A','league':'LEC','url':'https://trixcity.lol/match/123-team-b-vs-team-a-2027-01-15','score':'1-0','live':True}
NOW='2027-01-15T15:00:00Z'
def go(u,r,old=None,now=NOW):return sync.build(u,r,old or {},now,[None,None])
class SyncTests(unittest.TestCase):
 def test_fixture_and_live_final(self):
  initial=go([UP],[]);g=initial['matches'][0]
  self.assertEqual((g['date'],g['time'],g['status'],g['aScore']),('2027-01-16','00:00','scheduled',None))
  live=go([], [RESULT],initial,'2027-01-15T17:00:00Z');g=live['matches'][0]
  self.assertEqual((g['status'],g['date'],g['bestOf'],g['aScore'],g['bScore'],g['currentGame']),('live','2027-01-16',3,0,1,None))
  fin=go([], [{**RESULT,'score':'2-0','live':False}],live,'2027-01-15T18:00:00Z')
  self.assertEqual(fin['matches'][0]['status'],'final')
  regressed=go([UP], [RESULT],fin,'2027-01-15T19:00:00Z')
  self.assertEqual(regressed['matches'][0]['status'],'final')
  changed=go([], [{**RESULT,'score':'2-1','live':False}],fin,'2027-01-15T19:00:00Z')
  self.assertEqual(changed['matches'][0]['previousScore'],[0,2])
  self.assertEqual(changed['matches'][0]['scoreRevisions'],[{'score':[0,2],'correctedAt':'2027-01-15T19:00:00Z'}])
 def test_absent_and_reschedule(self):
  initial=go([UP],[])
  other={**UP,'url':'https://trixcity.lol/event/lec-2027-winter#m124','team_b':'Team C'}
  missing=go([other],[],initial)
  self.assertEqual(next(x for x in missing['matches'] if x['id']=='trix:123')['status'],'unconfirmed')
  updated=go([{**UP,'datetime_utc':'2027-01-18T16:00Z'}],[],initial)
  self.assertEqual(updated['matches'][0]['previousStartUtc'],'2027-01-15T16:00:00Z')
 def test_invalid_and_empty_fail_closed(self):
  initial=go([UP],[])
  with self.assertRaises(ValueError):go([],[],initial)
  with self.assertRaises(ValueError):go([UP,UP],[])
  with self.assertRaises(ValueError):go([{**UP,'datetime_utc':'2027-01-15T16:00'}],[])
  with self.assertRaises(ValueError):go([{**UP,'team_a':'Team C'}],[],initial)
 def test_past_own_score_never_fabricated(self):
  late=go([UP],[],now='2027-01-15T17:00:00Z')
  self.assertEqual(late['matches'][0]['status'],'unknown')
  final=go([], [{**RESULT,'live':False,'score':'2-1'}]);g=final['matches'][0]
  self.assertIsNone(g['date']);self.assertEqual(g['sourceDate'],'2027-01-15')
 def test_older_final_preserved_and_corrected_but_no_ancient_backfill(self):
  final=go([UP], [{**RESULT,'score':'2-0','live':False}],now='2027-01-15T18:00:00Z')
  newer={**RESULT,'team_a':'Team C','url':'https://trixcity.lol/match/124-team-c-vs-team-a-2027-02-10','score':'2-1','live':False}
  ancient={**RESULT,'url':'https://trixcity.lol/match/125-team-b-vs-team-a-2026-12-01','score':'2-1','live':False}
  saved=go([], [newer,ancient],final,'2027-02-10T19:00:00Z')
  self.assertEqual([x['id'] for x in saved['matches']],['trix:124'])
  self.assertEqual([x['id'] for x in saved['archivedFinals']],['trix:123'])
  self.assertEqual([saved['archivedFinals'][0]['aScore'],saved['archivedFinals'][0]['bScore']],[0,2])
  corrected=go([], [newer,{**RESULT,'score':'2-1','live':False}],saved,'2027-02-11T19:00:00Z')
  self.assertEqual([corrected['archivedFinals'][0]['aScore'],corrected['archivedFinals'][0]['bScore']],[1,2])
  self.assertEqual(corrected['archivedFinals'][0]['previousScore'],[0,2])
  self.assertEqual(corrected['archivedFinals'][0]['firstFinalObservedAt'],'2027-01-15T18:00:00Z')
 def test_isolate_conflict_and_publish_other_league(self):
  initial=go([UP],[])
  other={**UP,'league':'LCK','url':'https://trixcity.lol/event/lck-2027#m124','team_b':'Team C'}
  result=go([UP,{**UP,'team_b':'Conflict'},other],[],initial)
  self.assertEqual(result['quarantinedIds'],['trix:123'])
  self.assertEqual(result['quarantinedRows'],1)
  self.assertEqual(len(result['matches']),2)
  self.assertEqual(next(x for x in result['matches'] if x['id']=='trix:123')['b'],'Team B')
  self.assertEqual(result['sourceCounts']['LCK']['scheduled'],1)
 def test_live_score_preserved_as_observation_not_current_after_missing(self):
  initial=go([UP],[])
  live=go([], [RESULT],initial,'2027-01-15T17:00:00Z')
  repeat=go([UP], [RESULT],live,'2027-01-15T17:05:00Z')
  self.assertEqual(repeat['matches'][0]['liveObservedAt'],'2027-01-15T17:00:00Z')
  other={**UP,'url':'https://trixcity.lol/event/lec-2027-winter#m124','team_b':'Team C'}
  missing=go([other],[],repeat,'2027-01-15T18:00:00Z')
  g=next(x for x in missing['matches'] if x['id']=='trix:123')
  self.assertEqual((g['status'],g['aScore'],g['bScore'],g['currentGame']),('unconfirmed',None,None,None))
  self.assertEqual(g['lastLiveScore'],[0,1])
  self.assertEqual(g['lastLiveObservedAt'],'2027-01-15T17:00:00Z')
 def test_clinched_live_flag_does_not_create_final(self):
  initial=go([UP],[])
  g=go([], [{**RESULT,'score':'2-0'}],initial,'2027-01-15T17:00:00Z')['matches'][0]
  self.assertEqual((g['status'],g['aScore'],g['bScore']),('unknown',None,None))
 def test_partial_feed_failure_preserves_last_data_and_accepts_other_feed(self):
  first=go([UP],[])
  # Results endpoint fails, the new valid fixture still enters. No missing match is declared.
  other={**UP,'league':'LPL','url':'https://trixcity.lol/event/lpl-2027#m124','team_b':'Team C'}
  partial=sync.build([other],[],first,NOW,[None,None],availability=(True,False))
  self.assertEqual(partial['feedsAvailable'],{'upcoming':True,'results':False})
  self.assertEqual(next(g for g in partial['matches'] if g['id']=='trix:123')['status'],'scheduled')
  self.assertEqual(partial['sourceCounts']['LPL']['scheduled'],1)
  # Upcoming endpoint fails but real results can enter.
  nextp=sync.build([], [{**RESULT,'score':'2-0','live':False}],partial,'2027-01-15T18:00:00Z',[None,None],availability=(False,True))
  self.assertEqual(next(g for g in nextp['matches'] if g['id']=='trix:123')['status'],'final')
  self.assertIn('trix:124',[g['id'] for g in nextp['matches']])
  with self.assertRaises(ValueError):sync.build([],[],nextp,NOW,[None,None],availability=(False,False))
 def test_catalog_is_not_fixture_data(self):
  catalog=sync.read_catalog([{'league':'LCK','event':'lck-current','name':'LCK current','url':'https://trixcity.lol/event/lck-current'}])
  result=sync.build([UP],[],{},NOW,[None,None],catalog)
  self.assertEqual(result['sourceCatalog'][0]['league'],'LCK')
  self.assertNotIn('LCK',result['sourceCounts'])
  self.assertTrue(result['catalogAvailable'])
  retained=go([UP],[],result)
  self.assertEqual(retained['sourceCatalog'],catalog)
  self.assertFalse(retained['catalogAvailable'])
 def test_versioned_snapshot_rejects_stale_or_missing_publications(self):
  before='2027-01-15T14:00:00Z'; newer='2027-01-15T16:00:00Z'
  initial=sync.build([UP],[],{},NOW,[before,before])
  live=sync.build([], [RESULT],initial,'2027-01-15T17:00:00Z',[before,newer])
  self.assertEqual(live['matches'][0]['sourcePublishedAt'],newer)
  result_update={**RESULT,'score':'0-0'}
  held=sync.build([UP], [result_update],live,'2027-01-15T18:00:00Z',[newer,before])
  self.assertEqual(held['matches'][0]['status'],'live')
  self.assertEqual((held['matches'][0]['aScore'],held['matches'][0]['bScore']),(0,1))
  self.assertEqual(held['sourceResultsModified'],newer)
  self.assertEqual(held['feedsAvailable'],{'upcoming':True,'results':False})
  with self.assertRaises(ValueError):sync.build([UP],[result_update],held,'2027-01-15T18:00:00Z',[None,before])
 def test_versioned_correction_must_have_newer_publication(self):
  before='2027-01-15T14:00:00Z'; newer='2027-01-15T16:00:00Z'
  initial=sync.build([UP],[],{},NOW,[before,before])
  final=sync.build([UP], [{**RESULT,'score':'2-0','live':False}],initial,'2027-01-15T17:00:00Z',[before,newer])
  # With no unaffected source rows, the entire conflicting publication fails closed.
  with self.assertRaises(ValueError):sync.build([UP], [{**RESULT,'score':'2-1','live':False}],final,'2027-01-15T18:00:00Z',[before,newer])
  other={**UP,'team_b':'Team C','url':'https://trixcity.lol/event/lec-2027-winter#m124'}
  conflicting=sync.build([UP,other], [{**RESULT,'score':'2-1','live':False}],final,'2027-01-15T18:00:00Z',[before,newer])
  retained=next(x for x in conflicting['matches'] if x['id']=='trix:123')
  self.assertEqual((retained['aScore'],retained['bScore']),(0,2))
  self.assertIn('trix:123',conflicting['quarantinedIds'])
  corrected=sync.build([UP], [{**RESULT,'score':'2-1','live':False}],final,'2027-01-15T18:00:00Z',[before,'2027-01-15T17:30:00Z'])
  self.assertEqual((corrected['matches'][0]['aScore'],corrected['matches'][0]['bScore']),(1,2))
  self.assertEqual(corrected['matches'][0]['previousScore'],[0,2])
 def test_live_and_resumed_results_cannot_regress_observed_wins(self):
  initial=go([{**UP,'best_of':5}],[])
  live=go([], [{**RESULT,'score':'2-0'}],initial,'2027-01-15T17:00:00Z')
  other={**UP,'url':'https://trixcity.lol/event/lec-2027-winter#m124','team_b':'Team C'}
  for prior in [live,go([other],[],live,'2027-01-15T18:00:00Z')]:
   old=next(g for g in prior['matches'] if g['id']=='trix:123')
   for result in [{**RESULT,'score':'1-0'},{**RESULT,'score':'1-3','live':False}]:
    held=go([other],[result],prior,'2027-01-15T19:00:00Z')
    self.assertEqual(next(g for g in held['matches'] if g['id']=='trix:123'),old)
    self.assertIn('trix:123',held['quarantinedIds'])
   final=go([other],[{**RESULT,'score':'3-1','live':False}],prior,'2027-01-15T19:00:00Z')
   g=next(g for g in final['matches'] if g['id']=='trix:123')
   self.assertEqual((g['status'],g['aScore'],g['bScore']),('final',1,3))
 def test_same_publication_does_not_withdraw_future_fixture(self):
  stamp='2027-01-15T14:00:00Z';newer='2027-01-15T16:00:00Z'
  initial=sync.build([UP],[],{},NOW,[stamp,stamp])
  other={**UP,'url':'https://trixcity.lol/event/lec-2027-winter#m124','team_b':'Team C'}
  result={**RESULT,'url':'https://trixcity.lol/match/125-b-vs-a-2027-01-15','score':'2-0','live':False}
  for stamps in ([stamp,newer],[newer,stamp]):
   held=sync.build([other],[result],initial,'2027-01-15T17:00:00Z',stamps)
   self.assertEqual(next(g for g in held['matches'] if g['id']=='trix:123')['status'],'scheduled')
  moved=sync.build([other],[result],initial,'2027-01-15T17:00:00Z',[newer,newer])
  self.assertEqual(next(g for g in moved['matches'] if g['id']=='trix:123')['status'],'unconfirmed')
 def test_live_disappearance_can_be_confirmed_by_newer_results_only(self):
  stamp='2027-01-15T14:00:00Z';newer='2027-01-15T16:00:00Z'
  initial=sync.build([UP],[],{},NOW,[stamp,stamp])
  live=sync.build([], [RESULT],initial,'2027-01-15T17:00:00Z',[None,newer],availability=(False,True))
  other={**RESULT,'url':'https://trixcity.lol/match/125-b-vs-a-2027-01-15','score':'2-0','live':False}
  missed=sync.build([], [other],live,'2027-01-15T18:00:00Z',[None,'2027-01-15T17:30:00Z'],availability=(False,True))
  g=next(g for g in missed['matches'] if g['id']=='trix:123')
  self.assertEqual((g['status'],g['lastLiveScore']),('unconfirmed',[0,1]))
 def test_prior_live_fixture_cannot_restart_from_upcoming(self):
  stamp='2027-01-15T14:00:00Z';live_stamp='2027-01-15T16:00:00Z';fresh='2027-01-15T17:30:00Z';later='2027-01-15T18:15:00Z'
  initial=sync.build([UP],[],{},NOW,[stamp,stamp])
  live=sync.build([], [RESULT],initial,'2027-01-15T17:00:00Z',[None,live_stamp],availability=(False,True))
  rescheduled={**UP,'datetime_utc':'2027-01-20T16:00Z'}
  other={**RESULT,'url':'https://trixcity.lol/match/125-b-vs-a-2027-01-15','score':'2-0','live':False}
  held=sync.build([rescheduled],[RESULT],live,'2027-01-15T18:00:00Z',[fresh,live_stamp])
  self.assertEqual(held['matches'][0]['status'],'live')
  self.assertEqual(held['matches'][0]['startUtc'],'2027-01-15T16:00:00Z')
  missing=sync.build([rescheduled],[other],live,'2027-01-15T18:00:00Z',[fresh,fresh])
  g=next(g for g in missing['matches'] if g['id']=='trix:123')
  self.assertEqual((g['status'],g['lastLiveScore'],g['startUtc']),('unconfirmed',[0,1],'2027-01-15T16:00:00Z'))
  reset=sync.build([rescheduled],[],missing,'2027-01-15T19:00:00Z',[later,None],availability=(True,False))
  self.assertEqual(next(g for g in reset['matches'] if g['id']=='trix:123'),g)
  finished=sync.build([rescheduled],[{**RESULT,'score':'2-0','live':False}],reset,'2027-01-15T20:00:00Z',[later,later])
  self.assertEqual(next(g for g in finished['matches'] if g['id']=='trix:123')['status'],'final')
 def test_unsupported_only_results_cannot_withdraw_live_series(self):
  stamp='2027-01-15T14:00:00Z';live_stamp='2027-01-15T16:00:00Z';fresh='2027-01-15T17:30:00Z'
  initial=sync.build([UP],[],{},NOW,[stamp,stamp])
  live=sync.build([], [RESULT],initial,'2027-01-15T17:00:00Z',[None,live_stamp],availability=(False,True))
  unknown={**RESULT,'league':'ACADEMY','url':'https://trixcity.lol/match/125-b-vs-a-2027-01-15'}
  held=sync.build([UP],[unknown],live,'2027-01-15T18:00:00Z',[fresh,fresh])
  self.assertEqual(held['matches'][0]['status'],'live')
if __name__=='__main__':unittest.main()

