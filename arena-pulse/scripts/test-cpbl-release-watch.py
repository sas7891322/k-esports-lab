import hashlib,importlib.util,pathlib,tempfile,unittest
p=pathlib.Path(__file__).with_name('cpbl-release-watch.py')
spec=importlib.util.spec_from_file_location('watch',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ReleaseTest(unittest.TestCase):
 def raw(self):
  tag='v0.1.1-2026';name='CPBL-2026-OpenData.zip'
  return dict(tag_name=tag,html_url=m.PREFIX+tag,published_at='2026-11-07T14:39:50Z',assets=[dict(name=name,size=7048765,id=123,updated_at='2026-11-07T14:38:00Z',digest='sha256:'+'a'*64,browser_download_url='https://github.com/rebas-tw/rebas.tw-open-data/releases/download/'+tag+'/'+name)])
 def test_metadata_never_contains_scores(self):
  result=m.normalize(self.raw());self.assertEqual(result['tag'],'v0.1.1-2026');self.assertNotIn('games',result)
 def test_fail_closed(self):
  for v in [{'tag_name':'not-a-release'},{'html_url':'https://untrusted.test'},{'assets':[]},{'draft':True},{'published_at':'yesterday'}]:
   with self.assertRaises(ValueError):m.normalize({**self.raw(),**v})
 def test_same_tag_changed_asset_is_new_fingerprint(self):
  first=self.raw();second=self.raw();second['assets'][0]['digest']='sha256:'+'b'*64
  a,b=m.normalize(first),m.normalize(second)
  self.assertEqual(a['tag'],b['tag']);self.assertNotEqual(a['fingerprint'],b['fingerprint'])
  for bad in ('',None,'sha1:'+'a'*40):
   raw=self.raw();raw['assets'][0]['digest']=bad
   with self.assertRaises(ValueError):m.normalize(raw)
 def test_archive_checksum_and_skip_only_exact_fingerprint(self):
  spec=importlib.util.spec_from_file_location('refresh',p.with_name('cpbl-archive-refresh.py'))
  refresh=importlib.util.module_from_spec(spec);spec.loader.exec_module(refresh)
  meta=m.normalize(self.raw())
  self.assertFalse(refresh.already_imported(dict(release=meta['tag']),meta))
  self.assertTrue(refresh.already_imported(dict(release=meta['tag'],archiveFingerprint=meta['fingerprint']),meta))
  self.assertFalse(refresh.already_imported(dict(release=meta['tag'],archiveFingerprint='b'*64),meta))
  with tempfile.TemporaryDirectory() as d:
   f=pathlib.Path(d)/'archive.zip';f.write_bytes(b'abc')
   facts=dict(size=3,digest='sha256:'+hashlib.sha256(b'abc').hexdigest())
   refresh.verify_asset(f,facts)
   f.write_bytes(b'abd')
   with self.assertRaises(ValueError):refresh.verify_asset(f,facts)
 def test_same_tag_partial_or_conflicting_release_keeps_prior_metadata(self):
  raw=self.raw();old=m.normalize(raw);new=self.raw()
  new['assets'][0]['digest']='sha256:'+'b'*64
  with self.assertRaises(ValueError):m.validate_transition(old,m.normalize(new))
  new['assets'][0]['updated_at']='2026-11-07T15:00:00Z'
  m.validate_transition(old,m.normalize(new))
  other=dict(raw['assets'][0],name='CPBL-2026-TaiwanSeries-OpenData.zip',id=124,browser_download_url=raw['assets'][0]['browser_download_url'].replace('CPBL-2026-OpenData.zip','CPBL-2026-TaiwanSeries-OpenData.zip'))
  complete=m.normalize({**raw,'assets':[raw['assets'][0],other]})
  with self.assertRaises(ValueError):m.validate_transition(complete,old)
 def test_newer_timestamp_cannot_roll_back_archive_year_or_version(self):
  old=m.normalize(self.raw());older={**old,'tag':'v0.1.0-2026','publishedAt':'2026-12-01T00:00:00Z'}
  with self.assertRaises(ValueError):m.validate_transition(old,older)
  with self.assertRaises(ValueError):m.validate_transition(old,{**older,'tag':'v9.9.9-2025'})
if __name__=='__main__':unittest.main()

