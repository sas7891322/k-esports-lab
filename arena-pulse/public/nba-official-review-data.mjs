// Date-specific official result review evidence; checked against an additional public scoreboard.
export const nbaOfficialResultReviews=Object.freeze({
  "bdl-nba:21718381": {
    "homeId": "nba-team-ATL",
    "awayId": "nba-team-CHI",
    "startAt": "2026-12-30T00:00:00.000Z",
    "homeScore": 112,
    "awayScore": 111,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://www.nba.com/game/chi-vs-atl-0022600462",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba"
  },
  "bdl-nba:21718382": {
    "homeId": "nba-team-CHA",
    "awayId": "nba-team-ORL",
    "startAt": "2026-12-30T00:00:00.000Z",
    "homeScore": 102,
    "awayScore": 79,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://www.nba.com/game/orl-vs-cha-0022600463?watchFullGame=",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba"
  },
  "bdl-nba:21718383": {
    "homeId": "nba-team-IND",
    "awayId": "nba-team-LAC",
    "startAt": "2026-12-30T00:00:00.000Z",
    "homeScore": 120,
    "awayScore": 118,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://statsdmz.nba.com/pdfs/20261229/20261229_LACIND_book.pdf#page=1",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba",
    "note": "Official final scorer report; rapid source was stale, not accepted as a final."
  },
  "bdl-nba:21718384": {
    "homeId": "nba-team-DAL",
    "awayId": "nba-team-MIA",
    "startAt": "2026-12-30T01:00:00.000Z",
    "homeScore": 115,
    "awayScore": 99,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://www.nba.com/heat/news/coups-takeaways-miami-near-comeback-dallas-gardner-flagg",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba"
  },
  "bdl-nba:21718385": {
    "homeId": "nba-team-MEM",
    "awayId": "nba-team-SAS",
    "startAt": "2026-12-30T01:00:00.000Z",
    "homeScore": 104,
    "awayScore": 123,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://www.nba.com/game/0022600466-spurs-vs-grizzlies-memphis-tn-12-29-2026?watch=",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba"
  },
  "bdl-nba:21718386": {
    "homeId": "nba-team-OKC",
    "awayId": "nba-team-MIL",
    "startAt": "2026-12-30T01:00:00.000Z",
    "homeScore": 116,
    "awayScore": 104,
    "checkedAt": "2026-12-30T07:26:27.854Z",
    "official": "https://www.nba.com/game/0022600467-bucks-vs-thunder-oklahoma-city-ok-12-29-2026?watch=",
    "corroboration": "https://www.realtimesportsapi.com/scoreboard/nba"
  }
});
export function officialReviewedResult(m){
 const r=nbaOfficialResultReviews[m?.id];
 return r&&m.source==="bdl-nba"&&m.demo===false&&m.status==="final"&&m.homeId===r.homeId&&m.awayId===r.awayId&&m.startAt===r.startAt&&m.homeScore===r.homeScore&&m.awayScore===r.awayScore&&m.updatedAt===r.checkedAt?r:null;
}
