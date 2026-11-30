"""County social vulnerability, unemployment and poverty at every plant site.

Source: CDC/ATSDR Social Vulnerability Index (SVI) 2022, U.S. county file
(built from ACS 2018-2022 5-year estimates).
  https://www.atsdr.cdc.gov/place-health/php/svi/index.html
  RPL_THEMES  overall SVI percentile rank among U.S. counties (0-1, higher = more vulnerable)
  EP_UNEMP    % of civilians 16+ unemployed
  EP_POV150   % of people below 150% of the poverty line
Joined on state + county name. Not covered: Puerto Rico (separate SVI file)
and Connecticut, whose 2022 rows are planning regions rather than the
counties EIA-860M uses.

Usage: python scripts/community.py
Inputs:  coal_plants_truck_proximity.csv, retired_plants_truck_proximity.csv,
         idle_fossil_plants.csv
Output:  plant_community.csv
Download is kept in data/raw/svi/ (git-ignored).
"""
import re

import pandas as pd
import requests

from common import ROOT

RAW = ROOT / "data" / "raw" / "svi"
URL = "https://svi.cdc.gov/Documents/Data/2022/csv/states_counties/SVI_2022_US_county.csv"
INPUTS = ["coal_plants_truck_proximity.csv", "retired_plants_truck_proximity.csv", "idle_fossil_plants.csv"]
SUFFIX = re.compile(r" (County|Parish|Borough|Census Area|City and Borough|Municipality)$")
CITY = re.compile(r" [Cc]ity$")


def norm(name) -> str:
    return re.sub(r"[^a-z]", "", str(name).lower())


def main() -> None:
    path = RAW / URL.rsplit("/", 1)[1]
    if not path.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        r = requests.get(URL, timeout=300)
        r.raise_for_status()
        path.write_bytes(r.content)
    s = pd.read_csv(path, dtype={"FIPS": str})
    s = s.replace(-999, pd.NA)
    # Keys: the name without "County"/"Parish"/... ("St. Louis City" stays
    # "stlouiscity"), plus the bare name of an independent city ("chesapeake")
    # where no county already has it, since EIA writes some cities either way.
    s["key"] = s.ST_ABBR + "|" + s.COUNTY.str.replace(SUFFIX, "", regex=True).map(norm)
    cities = s[s.COUNTY.str.contains(r" [Cc]ity$")].copy()
    cities["key"] = cities.ST_ABBR + "|" + cities.COUNTY.str.replace(CITY, "", regex=True).map(norm)
    s = pd.concat([s, cities[~cities.key.isin(s.key)]])
    s = s.rename(columns={"FIPS": "county_fips", "RPL_THEMES": "svi_overall", "EP_UNEMP": "unemployment_pct",
                          "EP_POV150": "poverty150_pct", "E_TOTPOP": "county_pop"})

    sites = pd.concat([pd.read_csv(ROOT / f, usecols=["Plant ID", "state", "county"]) for f in INPUTS])
    sites = sites.drop_duplicates("Plant ID")
    sites["key"] = sites.state + "|" + sites.county.map(norm)
    out = sites.merge(s[["key", "county_fips", "svi_overall", "unemployment_pct", "poverty150_pct", "county_pop"]],
                      on="key", how="inner").drop(columns=["key", "state", "county"])
    out.sort_values("Plant ID").to_csv(ROOT / "plant_community.csv", index=False)
    miss = sites[~sites["Plant ID"].isin(out["Plant ID"])]
    print(f"wrote plant_community.csv: {len(out)} of {len(sites)} sites "
          f"(no match: {miss.state.value_counts().to_dict()})")


if __name__ == "__main__":
    main()
