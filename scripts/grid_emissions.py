"""Grid carbon intensity at every plant site (EPA eGRID) and CO2 avoided per
electric truck-mile.

Source: U.S. EPA eGRID2023 (rev 2, Jun 2025): subregion total-output CO2e
emission rate (SRC2ERTA, lb/MWh), the standard location-based grid factor
under the GHG Protocol Scope 2 guidance, and the interconnection grid gross
loss factor (GGL sheet). Plants are placed in a subregion by point-in-polygon
with EPA's subregion shapefile (nearest subregion for points just offshore).
  https://www.epa.gov/egrid/download-data
  https://www.epa.gov/egrid/egrid-mapping-files

Screening model for a Class 8 truck (see analysis.md, "From grid intensity to
emissions avoided"):
  diesel   = DIESEL_KG_GAL / DIESEL_MPG                 kg CO2 / mi (tailpipe)
  electric = EV_KWH_MI * CHARGE_LOSS * delivered g/kWh  kg CO2e / mi
  avoided  = diesel - electric  (negative = worse than diesel)
Delivered intensity = output rate / (1 - grid gross loss), i.e. per kWh that
reaches the charger.

Usage: python scripts/grid_emissions.py
Inputs:  coal_plants_truck_proximity.csv, retired_plants_truck_proximity.csv,
         idle_fossil_plants.csv
Output:  plant_grid_emissions.csv
Downloads are kept in data/raw/egrid/ (git-ignored).
"""
from pathlib import Path

import geopandas as gpd
import pandas as pd
import requests

from common import CRS, ROOT

RAW = ROOT / "data" / "raw" / "egrid"
XLSX_URL = "https://www.epa.gov/system/files/documents/2025-06/egrid2023_data_rev2.xlsx"
SHP_URL = "https://www.epa.gov/system/files/other-files/2025-01/egrid2023_subregions.zip"
YEAR = "23"
INPUTS = ["coal_plants_truck_proximity.csv", "retired_plants_truck_proximity.csv", "idle_fossil_plants.csv"]

LB_TO_KG = 0.45359237
DIESEL_KG_GAL = 10.21   # EPA GHG Emission Factors Hub, diesel fuel
DIESEL_MPG = 6.5        # AFDC average, combination trucks
EV_KWH_MI = 2.0         # NACFE Run on Less - Electric, Class 8 BEV
CHARGE_LOSS = 1.1       # charger + battery round-trip
DIESEL_KG_MI = DIESEL_KG_GAL / DIESEL_MPG
# EIA-860M has no interconnection column; map eGRID subregions to the GGL regions.
INTERCONNECT = {"ERCT": "ERCOT", "AKGD": "Alaska", "AKMS": "Alaska", "HIMS": "Hawaii", "HIOA": "Hawaii",
                **dict.fromkeys(["AZNM", "CAMX", "NWPP", "RMPA"], "Western")}


def download(url: str) -> Path:
    path = RAW / url.rsplit("/", 1)[1]
    if not path.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        print(f"  downloading {url}")
        r = requests.get(url, timeout=600)
        r.raise_for_status()
        path.write_bytes(r.content)
    return path


def ev_kg_mi(g_kwh):
    return EV_KWH_MI * CHARGE_LOSS * g_kwh / 1000


def main() -> None:
    xlsx, shp = download(XLSX_URL), download(SHP_URL)
    sr = pd.read_excel(xlsx, sheet_name=f"SRL{YEAR}", header=1)
    ggl = pd.read_excel(xlsx, sheet_name=f"GGL{YEAR}", header=1).set_index("REGION").GGRSLOSS
    sr = pd.DataFrame({
        "egrid_subregion": sr.SUBRGN, "egrid_subregion_name": sr.SRNAME,
        "egrid_co2e_g_kwh": sr.SRC2ERTA * LB_TO_KG,          # lb/MWh -> kg/MWh = g/kWh
    })
    sr["egrid_gross_loss"] = sr.egrid_subregion.map(INTERCONNECT).fillna("Eastern").map(ggl)
    sr.loc[sr.egrid_subregion == "PRMS", "egrid_gross_loss"] = ggl["U.S."]
    sr["egrid_co2e_g_kwh_delivered"] = sr.egrid_co2e_g_kwh / (1 - sr.egrid_gross_loss)

    sites = pd.concat([pd.read_csv(ROOT / f, usecols=["Plant ID", "lat", "lon"]) for f in INPUTS])
    sites = sites.dropna().drop_duplicates("Plant ID").reset_index(drop=True)
    pts = gpd.GeoDataFrame(sites[["Plant ID"]], crs=4326, geometry=gpd.points_from_xy(sites.lon, sites.lat))
    polys = gpd.read_file(f"zip://{shp}")[["Subregion", "geometry"]]
    # Nearest within an equal-area CRS; distance 0 = inside the polygon.
    # (Alaska/Hawaii/PR fall outside EPSG:5070's intended area but still resolve correctly to their own subregions.)
    j = gpd.sjoin_nearest(pts.to_crs(CRS), polys.to_crs(CRS), distance_col="d").drop_duplicates("Plant ID")
    out = j[["Plant ID", "Subregion"]].rename(columns={"Subregion": "egrid_subregion"}).merge(sr, how="left")
    print(f"  {len(out)} sites, {(j.d > 0).sum()} placed in the nearest subregion (outside every polygon)")

    out["diesel_kg_mi"] = DIESEL_KG_MI
    out["ev_kg_mi_egrid"] = ev_kg_mi(out.egrid_co2e_g_kwh_delivered)
    out["co2_avoided_kg_mi_egrid"] = DIESEL_KG_MI - out.ev_kg_mi_egrid
    out = out.sort_values("Plant ID").round(4)
    out.to_csv(ROOT / "plant_grid_emissions.csv", index=False)
    be = DIESEL_KG_MI * 1000 / (EV_KWH_MI * CHARGE_LOSS)
    print(f"wrote plant_grid_emissions.csv: {len(out)} sites; break-even grid = {be:.0f} g/kWh delivered; "
          f"{(out.co2_avoided_kg_mi_egrid <= 0).sum()} sites where an electric truck is no better than diesel")


if __name__ == "__main__":
    main()
