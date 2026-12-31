"""Deterministic archival tests; fixtures are synthetic, never public scores."""
import datetime as dt,importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('sync',pathlib.Path(__file__).with_name('lol-history-sync.py'))
sync=importlib.util.module_from_spec(spec);spec.loader.exec_module(sync)
def game(id,date,winner='a'):
    return {'id':f'chaincc:2027:{id}','league':'LEC','date':date,'number':1,'a':'A','b':'B','winner':winner}
class HistoryTests(unittest.TestCase):
 def test_recent_window_and_retained_previous_games(self):
  first=sync.packet([game('1','2027-01-01'),game('2','2027-01-15'),game('3','2027-01-16')],0,dt.date(2027,1,16))
  self.assertEqual([g['id'] for g in first['games']],['chaincc:2027:3','chaincc:2027:2'])
  nextp=sync.packet([game('1','2027-01-01'),game('4','2027-02-15')],0,dt.date(2027,2,15),first)
  self.assertEqual([g['id'] for g in nextp['archivedGames']],['chaincc:2027:3','chaincc:2027:2'])
  self.assertEqual(len(nextp['games']),1)
  self.assertEqual(nextp['collectionStart'],first['collectionStart'])
  corrected=sync.packet([game('4','2027-02-15'),game('2','2027-01-15','b')],0,dt.date(2027,2,16),nextp)
  g=next(g for g in corrected['archivedGames'] if g['id']=='chaincc:2027:2')
  self.assertEqual(g['winner'],'b');self.assertEqual(g['winnerRevisions'][0]['winner'],'a')
 def test_missing_recent_is_retained(self):
  a=sync.packet([game('1','2027-01-01'),game('2','2027-01-02')],0,dt.date(2027,1,2))
  b=sync.packet([game('2','2027-01-02')],0,dt.date(2027,1,3),a)
  self.assertEqual(len(b['games']),2);self.assertEqual(b['retainedMissing'],1)
 def test_regression_conflict_and_duplicate_fail_closed(self):
  a=sync.packet([game('2','2027-01-02')],0,dt.date(2027,1,2))
  for rows in [[game('1','2027-01-01')],[{**game('2','2027-01-02'),'a':'Changed'}],[game('2','2027-01-02'),game('2','2027-01-02')]]:
   with self.assertRaises(ValueError):sync.packet(rows,0,dt.date(2027,1,3),a)
 def test_new_year_missing_file_preserves_previous_season_and_accepts_available_corrections(self):
  old={**game('old','2026-12-30'),'id':'chaincc:2026:old'}
  new=game('new','2027-01-04')
  first=sync.packet([old,new],0,dt.date(2027,1,4),available_years=[2026,2027])
  partial=sync.packet([{**old,'winner':'b'}],0,dt.date(2027,1,5),first,[2026],[2027])
  self.assertEqual(partial['latest'],'2027-01-04')
  self.assertEqual(partial['unavailableYears'],[2027])
  self.assertEqual(partial['retainedMissing'],0)
  by_id={g['id']:g for g in partial['games']}
  self.assertEqual(by_id[new['id']],new)
  self.assertEqual(by_id[old['id']]['winnerRevisions'][0]['winner'],'a')
  self.assertEqual(by_id[old['id']]['winner'],'b')
  recovered=sync.packet([{**old,'winner':'b'},new,game('newer','2027-01-06')],0,dt.date(2027,1,6),partial,[2026,2027],[])
  self.assertEqual(recovered['latest'],'2027-01-06')
  self.assertEqual(recovered['unavailableYears'],[])
  self.assertEqual(len(recovered['games']),3)
 def test_regression_in_available_year_is_not_masked_by_other_missing_year(self):
  prev=sync.packet([game('latest','2027-01-04')],0,dt.date(2027,1,4),available_years=[2027],unavailable_years=[2026])
  with self.assertRaises(ValueError):
   sync.packet([game('earlier','2027-01-02')],0,dt.date(2027,1,5),prev,[2027],[2026])
if __name__=='__main__':unittest.main()
