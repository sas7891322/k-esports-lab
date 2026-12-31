// Beta 34C: user explicitly requested live references, not a grant of rights.
// Existing official global source inventory is retained in docs; the test UI
// now requests each team's official primary mark rather than the global wordmark.
// Primary marks may include lettering integral to the artwork. No image alteration.
// Permission for public/commercial use remains unconfirmed.
export const nbaDirectLogoEnabled=true;
export const nbaDirectLogoIds=Object.freeze({
 "ATL": "1610612737",
 "BOS": "1610612738",
 "BKN": "1610612751",
 "CHA": "1610612766",
 "CHI": "1610612741",
 "CLE": "1610612739",
 "DAL": "1610612742",
 "DEN": "1610612743",
 "DET": "1610612765",
 "GSW": "1610612744",
 "HOU": "1610612745",
 "IND": "1610612754",
 "LAC": "1610612746",
 "LAL": "1610612747",
 "MEM": "1610612763",
 "MIA": "1610612748",
 "MIL": "1610612749",
 "MIN": "1610612750",
 "NOP": "1610612740",
 "NYK": "1610612752",
 "OKC": "1610612760",
 "ORL": "1610612753",
 "PHI": "1610612755",
 "PHX": "1610612756",
 "POR": "1610612757",
 "SAC": "1610612758",
 "SAS": "1610612759",
 "TOR": "1610612761",
 "UTA": "1610612762",
 "WAS": "1610612764"
});
export const nbaDirectLogoUrl=abbreviation=>Object.hasOwn(nbaDirectLogoIds,abbreviation)?'https://cdn.nba.com/logos/nba/'+nbaDirectLogoIds[abbreviation]+'/primary/L/logo.svg':null;
