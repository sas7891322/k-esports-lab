// 2026-12-26 manual spot-check. Individual public factual observations, not a scraped feed.
// date/time are league-local. Only explicitly checked fields are overridden; source rows remain intact.
const checked='2026-12-26';
const check=(id,localDate,localTime,ft,refs)=>Object.freeze({id,localDate,localTime,ft,refs:Object.freeze(refs),checked});
export const officialChecks=Object.freeze([
 check('of-2026-27-en-AVL-LEE','2026-12-26','12:30',null,['https://www.premierleague.com/en/news/4804117/team-news-for-leeds-encounter']),
 check('of-2026-27-en-CHE-AVL','2026-12-21','20:00',[0,2],['https://www.chelseafc.com/en/news/article/chelsea-vs-aston-villa-fixture-details-confirmed','https://www.chelseafc.com/en/news/article/match-report-chelsea-0-2-aston-villa']),
 check('of-2026-27-en-FUL-MUN','2026-09-20',null,[1,1],['https://www.premierleague.com/en/news/4724954/fulham-1-1-manchester-united']),
 check('of-2026-27-es-RMA-GET','2027-01-03','16:15',null,['https://www.laliga.com/clubes/real-madrid/proximos-partidos']),
 check('of-2026-27-es-SEV-RAC','2026-12-19','14:00',[4,0],['https://www.laliga.com/laliga-easports/resultados/2026-27/jornada-17']),
 check('of-2026-27-es-VAL-RSO','2026-09-20','21:00',[2,3],['https://www.laliga.com/es-US/noticias/horarios-de-la-septima-jornada-de-laliga-ea-sports-2026-27','https://iaas-public-front-pro.laliga.com/en-AR/match/temporada-2026-2027-laliga-ea-sports-valencia-cf-real-sociedad-7']),
 check('of-2026-27-de-VFB-FCA','2027-01-09','15:30',null,['https://products.bundesliga.com/fixtures/export/pdf?league%5B0%5D=1d570dd9-b10b-44de-9f64-8c91e56bf168&matchday%5B0%5D=15&season=b2f90c16-d6ef-40b1-a974-e6b1bf102c2a#page=1']),
 check('of-2026-27-de-FCA-SCP','2026-12-19','15:30',[3,2],['https://products.bundesliga.com/fixtures/export/pdf?league%5B0%5D=1d570dd9-b10b-44de-9f64-8c91e56bf168&matchday%5B0%5D=14&season=b2f90c16-d6ef-40b1-a974-e6b1bf102c2a#page=1','https://www.bundesliga.com/en/bundesliga/news/augsburg-paderborn-match-report-highlights-matchday-14-40489?googsrc=ai-uk']),
 check('of-2026-27-de-SCP-TSG','2026-09-20',null,[3,1],['https://www.bundesliga.com/en/bundesliga/news/paderborn-hoffenheim-match-report-highlights-matchday-4-39291']),
 check('of-2026-27-it-UDI-ATA','2027-01-03','15:00',null,['https://images.legaseriea.it/image/private/fl_attachment/prd/gvoqfeyc1egyhqtf76z2.pdf#page=10']),
 check('of-2026-27-it-VEN-MON','2026-12-20',null,[1,2],['https://www.legaseriea.it/serie-a/news/venezia-monza-2026-2027-1-2-cronaca-risultato-gol']),
 check('of-2026-27-it-MIL-LEC','2026-09-20',null,[3,0],['https://www.legaseriea.it/serie-a/news/milan-lecce-2026-2027-3-0-cronaca-risultato-gol']),
 check('of-2026-27-fr-LMF-OL','2027-01-03','15:00',null,['https://ligue1.com/fr/articles/l1_article_5979-programmation-tv-de-la-j13-a-la-j18']),
 check('of-2026-27-fr-OL-OM','2026-12-13','20:45',[1,2],['https://ligue1.com/fr/articles/l1_article_5979-programmation-tv-de-la-j13-a-la-j18','https://ligue1.com/fr/articles/l1_article_6192-j14-les-enseignements-du-week-end-l1-2627']),
 check('of-2026-27-fr-OM-PSG','2026-09-20','20:45',[1,2],['https://ligue1.com/en/competitions/ligue1mcdonalds/results?gameweek=5','https://ligue1.com/fr/articles/l1_article_5867-'])
]);
