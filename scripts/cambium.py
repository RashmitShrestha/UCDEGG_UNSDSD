"""Forward-looking marginal emissions at every plant site (NREL Cambium 2024).

Source: NREL (now NLR) Cambium 2024, Mid-case scenario, long-run marginal
emission rate (lrmer_co2e: combustion + precombustion CO2e, kg/MWh at the
busbar), by GEA region, month x hour, for 2025-2050 in 5-year steps.
  https://www.nrel.gov/analysis/cambium.html
NREL's data catalog was offline when this was written, so the files come from
Catalyst Cooperative's Zenodo mirror of the full release (doi 10.5281/zenodo.18036226).

What it computes for each GEA region:
  * levelized LRMER over the hub's life (HUB_START..HUB_START+HUB_YEARS-1):
    years between Cambium's 5-year steps are interpolated linearly, then
    averaged with a DISCOUNT real discount rate (0 = plain average).
  * "flat": charging spread evenly over all 24 hours.
  * "smart": a swap station charging its battery stock only in the
    CHARGE_HOURS cleanest hours of each month's average day.
  * all rates at end use: busbar / (1 - marginal distribution loss).
Plants are placed in a GEA region by point-in-polygon (lower 48 only; Cambium
doesn't model Alaska, Hawaii or Puerto Rico).

Usage: python scripts/cambium.py
Inputs:  coal_plants_truck_proximity.csv, retired_plants_truck_proximity.csv,
         idle_fossil_plants.csv
Outputs: plant_cambium.csv            one row per plant
         cambium_hourly_profile.csv   levelized LRMER by region and local hour
Downloads are kept in data/raw/cambium/ (git-ignored).
"""
import io
import zipfile

import geopandas as gpd
import numpy as np
import pandas as pd
import requests

from common import CRS, ROOT
from grid_emissions import DIESEL_KG_MI, ev_kg_mi

RAW = ROOT / "data" / "raw" / "cambium"
ZIP_URL = "https://zenodo.org/api/records/18036226/files/nrelcambium2024_all.zip/content"
MONTH_HOUR = "nrelcambium2024_2024__all__all__month_hour__gea_regions.zip"
SHAPES = "nrelcambium2024_2024__all__gea_mappings_and_shapefiles__all__gea_regions_2023.zip"
INPUTS = ["coal_plants_truck_proximity.csv", "retired_plants_truck_proximity.csv", "idle_fossil_plants.csv"]

SCENARIO = "MidCase"
HUB_START, HUB_YEARS = 2027, 20
DISCOUNT = 0.0
CHARGE_HOURS = 12


def inner(name: str) -> zipfile.ZipFile:
    """One of the zips inside the release archive (downloaded once, ~50 MB)."""
    outer = RAW / "nrelcambium2024_all.zip"
    if not outer.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        print(f"  downloading {ZIP_URL}")
        r = requests.get(ZIP_URL, timeout=1200)
        r.raise_for_status()
        outer.write_bytes(r.content)
    return zipfile.ZipFile(io.BytesIO(zipfile.ZipFile(outer).read(name)))


def load_month_hour() -> pd.DataFrame:
    z = inner(MONTH_HOUR)
    with z.open(z.namelist()[0]) as f:
        d = pd.read_csv(f, skiprows=5, usecols=["scenario", "gea", "t", "month", "hour", "lrmer_co2e", "distloss_rate_marg"])
    d = d[d.scenario == SCENARIO]
    d["g_kwh"] = d.lrmer_co2e / (1 - d.distloss_rate_marg)   # kg/MWh == g/kWh, busbar -> end use
    return d


def year_weights(model_years) -> pd.Series:
    """Weight on each Cambium model year so that a weighted sum equals the
    discounted average over the hub life, with linear interpolation between
    model years."""
    ys = np.array(sorted(model_years))
    w = pd.Series(0.0, index=ys)
    life = range(HUB_START, HUB_START + HUB_YEARS)
    for i, y in enumerate(life):
        df = (1 + DISCOUNT) ** -i
        k = np.clip(np.searchsorted(ys, y, side="right") - 1, 0, len(ys) - 2)
        f = np.clip((y - ys[k]) / (ys[k + 1] - ys[k]), 0, 1)
        w[ys[k]] += df * (1 - f)
        w[ys[k + 1]] += df * f
    return w / w.sum()


def main() -> None:
    d = load_month_hour()
    w = year_weights(d.t.unique())
    d["w"] = d.t.map(w)
    # levelize over years -> one 12 x 24 grid per region
    grid = (d.assign(x=d.g_kwh * d.w).groupby(["gea", "month", "hour"]).x.sum().rename("g_kwh").reset_index())
    flat = grid.groupby("gea").g_kwh.mean()
    smart = (grid.sort_values("g_kwh").groupby(["gea", "month"]).head(CHARGE_HOURS)
             .groupby("gea").g_kwh.mean())
    today = d[d.t == d.t.min()].groupby("gea").g_kwh.mean()
    regions = pd.DataFrame({
        f"cambium_lrmer_{d.t.min()}_g_kwh": today,
        "cambium_lrmer_g_kwh": flat,
        "cambium_lrmer_smart_g_kwh": smart,
    })
    profile = grid.groupby(["gea", "hour"]).g_kwh.mean().round(1).reset_index()
    profile = profile.rename(columns={"gea": "cambium_gea", "g_kwh": "lrmer_g_kwh"})
    profile.to_csv(ROOT / "cambium_hourly_profile.csv", index=False)

    z = inner(SHAPES)
    shp_zip = zipfile.ZipFile(io.BytesIO(z.read("gea_shapefiles.zip")))
    tmp = RAW / "gea_shapefiles"
    shp_zip.extractall(tmp)
    polys = gpd.read_file(next(tmp.rglob("*.shp")))[["transgrp", "geometry"]].to_crs(CRS)

    sites = pd.concat([pd.read_csv(ROOT / f, usecols=["Plant ID", "state", "lat", "lon"]) for f in INPUTS])
    sites = sites.dropna(subset=["lat", "lon"]).drop_duplicates("Plant ID")
    sites = sites[~sites.state.isin({"AK", "HI", "PR"})]
    pts = gpd.GeoDataFrame(sites[["Plant ID"]], crs=4326, geometry=gpd.points_from_xy(sites.lon, sites.lat)).to_crs(CRS)
    j = gpd.sjoin_nearest(pts, polys, distance_col="d").drop_duplicates("Plant ID")
    out = (j[["Plant ID", "transgrp"]].rename(columns={"transgrp": "cambium_gea"})
           .merge(regions, left_on="cambium_gea", right_index=True, how="left"))
    for k in ("", "_smart"):
        out[f"co2_avoided_kg_mi_cambium{k}"] = DIESEL_KG_MI - ev_kg_mi(out[f"cambium_lrmer{k}_g_kwh"])
    out = out.sort_values("Plant ID").round(4)
    out.to_csv(ROOT / "plant_cambium.csv", index=False)
    print(f"wrote plant_cambium.csv: {len(out)} lower-48 sites ({(j.d > 0).sum()} placed in the nearest region), "
          f"{SCENARIO}, levelized {HUB_START}-{HUB_START + HUB_YEARS - 1}; cambium_hourly_profile.csv")
    print(regions.round(0).to_string())


if __name__ == "__main__":
    main()
