# Retired coal plants as EV-truck charging hubs: analysis

## The idea

Retired coal plants already have a high-voltage grid connection: a switchyard, step-up transformers and transmission lines built to carry hundreds of megawatts. Many also sit near major freight corridors. Building a large truck-charging site normally means waiting years for a new grid connection. These sites could reuse the one that is already there, ideally paired with solar, wind or batteries placed on the same site.

## Headline numbers

| Metric | Value |
|---|---|
| Coal plants fully retired, 2015–2025 (lower 48) | **184 plants** |
| Combined coal capacity of those plants | **104,447 MW (≈104.4 GW)** |
| Median plant size | 385 MW (mean 568 MW; range 1.5–2,741 MW) |
| Retired plants with a 230 kV+ line within 1 mile | 111 plants, ≈89.2 GW |
| Retired plants within 5 miles of a 1,000+ trucks/day freight route | 95 plants, ≈47.4 GW |
| More plants with coal units scheduled to retire by 2030 | 33 plants, ≈36.8 GW of units retiring |

"Retired" means every coal unit at the plant is retired. Plants that are still partly running are listed separately with their planned retirement dates (see `coal_plants_truck_proximity.csv`).

### Retirements by year

| Year | Plants | MW |
|---|---:|---:|
| 2015 | 38 | 16,608 |
| 2016 | 21 | 6,176 |
| 2017 | 13 | 5,121 |
| 2018 | 18 | 14,692 |
| 2019 | 26 | 13,387 |
| 2020 | 17 | 10,581 |
| 2021 | 13 | 5,189 |
| 2022 | 19 | 16,304 |
| 2023 | 11 | 8,105 |
| 2024 | 4 | 4,631 |
| 2025 | 4 | 3,654 |
| **Total** | **184** | **104,447** |

Top states by retired megawatts: Ohio (13.9 GW, 14 plants), Texas (7.6 GW), Illinois (6.7 GW), Kentucky (6.0 GW), Michigan (5.9 GW), Georgia (5.9 GW), Pennsylvania (5.8 GW).

## How much power can the existing T&D handle?

### Short answer: about 104 GW, roughly equal to the former nameplate capacity

A plant's grid connection was designed and studied to export its full output. That includes the step-up transformers, the switchyard breakers and the outgoing lines. **So the best estimate of each site's grid capacity is the plant's former coal nameplate MW.** Across all 184 sites, that is about **104 GW**. For a single site, it is typically 100–1,000 MW (median 385 MW).

### Voltage of the lines at each site

To check whether the high-voltage lines are still there, I queried the HIFLD transmission-line dataset for lines within 1 mile of each retired plant (`retired_plants_transmission.csv`).

| Highest voltage within 1 mile | Plants | Retired coal MW | Typical capacity of one circuit* |
|---|---:|---:|---|
| 500–765 kV | 21 | 26,156 | ~2,500–4,000 MW |
| 345 kV | 50 | 44,324 | ~1,200 MW |
| 230 kV | 40 | 18,688 | ~450 MW |
| 115–161 kV | 56 | 14,615 | ~150–250 MW |
| None mapped within 1 mile | 17 | 664 | — |

\*These are rough planning figures for one overhead AC circuit. Actual ratings depend on the conductor, weather and terminal equipment. Most sites have several circuits.

- **167 of 184 sites (≈104 GW)** still have mapped transmission within 1 mile, and **111 sites (≈89 GW)** have a line at 230 kV or higher. At that voltage, a single circuit can carry hundreds of megawatts to several gigawatts.
- The 17 sites with no mapped line are all small (664 MW combined): mostly industrial or institutional boilers such as paper mills and campus steam plants, which may never have had a dedicated high-voltage line. An earlier run reported 25 such sites, including Bruce Mansfield (PA, 2.7 GW) and Wansley (GA, 1.9 GW). Those were failed HIFLD queries that had been recorded as "no lines". Re-queried, they show 345 kV and 500 kV lines respectively. `fetch_transmission.py` now stops with an error when a query fails instead of recording zero lines.
- `retired_plants_transmission.csv` also has a `line_thermal_mw_est` column, which adds up the rough ratings of every mapped line segment. **Don't quote it as site capacity.** HIFLD splits lines into many segments, and lines that simply pass through a substation get counted too. That inflates the total (762 GW across all sites) far above what any site could actually draw. Use it only to rank sites against each other.

### What that means for truck charging

| Example site | Grid capacity | Megawatt chargers (MCS) it could supply at once |
|---|---|---|
| Median retired plant | ~385 MW | ~380 at 1 MW, or ~100 at the 3.75 MW MCS maximum |
| Small plant | ~100 MW | ~100 at 1 MW |
| Large plant | ~1,000+ MW | 1,000+ at 1 MW |

The Megawatt Charging System (MCS, SAE J3271) supports up to about 3.75 MW per charger. Real-world heavy-truck chargers today mostly run at about 1 MW. Even a small retired plant's grid connection is far larger than any truck stop would need. The limiting factors will be the points under caveats below, not the wires.

## Overlap with freight corridors

Freight data: FHWA FAF5 2022 highway assignment, limited to road segments carrying at least 1,000 trucks per day (`retired_plants_truck_proximity.csv`).

| Distance to a 1,000+ trucks/day route | Plants | Retired MW |
|---|---:|---:|
| ≤ 1 mile | 26 | 7,808 |
| ≤ 5 miles | 95 | 47,416 |
| ≤ 10 miles | 128 | 67,271 |

The median retired plant is 4.8 miles from such a route.

### Shortlist: a strong grid connection next to heavy truck traffic

These sites meet all three filters: ≤5 miles to the freight network, ≥230 kV transmission within 1 mile, and ≥2,500 trucks/day within 10 miles. **35 plants, 24.9 GW** qualify. The top 15 by truck volume:

| Plant | State | Coal MW | Retired | Max kV | Miles to route | Route | Busiest segment ≤10 mi (trucks/day) |
|---|---|---:|---:|---:|---:|---|---:|
| Will County | IL | 1,269 | 2022 | 345 | 2.6 | I-355 | 9,212 |
| Logan Generating Plant | NJ | 242 | 2022 | 230 | 2.4 | I-495 | 8,466 |
| Avon Lake | OH | 766 | 2022 | 345 | 2.8 | I-90 | 7,052 |
| Allen | TN | 990 | 2018 | 500 | 4.1 | I-55 | 6,240 |
| Bull Run | TN | 950 | 2023 | 500 | 3.0 | — | 5,204 |
| FirstEnergy Eastlake | OH | 1,257 | 2015 | 345 | 3.7 | I-90 | 5,117 |
| Kraft | GA | 208 | 2015 | 230 | 1.8 | GA-21 | 5,017 |
| St Johns River Power Park | FL | 1,358 | 2018 | 230 | 1.2 | I-295 | 4,683 |
| Bridgeport Station | CT | 400 | 2021 | 345 | 0.3 | I-95 | 4,661 |
| Valmont | CO | 192 | 2017 | 230 | 2.1 | SR-157 | 4,589 |
| C R Huntley | NY | 780 | 2016 | 230 | 4.5 | — | 4,324 |
| Cherokee | CO | 421 | 2015 | 230 | 0.8 | I-270 | 4,269 |
| Pleasant Prairie | WI | 1,233 | 2018 | 345 | 2.0 | — | 4,092 |
| R Gallagher | IN | 600 | 2021 | 345 | 1.3 | I-64 | 4,054 |
| Scholz | FL | 98 | 2015 | 230 | 2.5 | I-10 | 3,951 |

"—" means the nearest network segment has no signed route number in FAF5.

## Caveats

1. **Grid connection rights often expire after retirement.** In PJM, for example, a retired plant keeps its "capacity interconnection rights" for about a year unless they are transferred to a replacement project. Check site by site whether those rights are still held, sold, or already reused.
2. **Many sites are already being reused.** TVA's Allen site, for example, now has a gas plant using that connection. Gas plants, battery storage, solar and data centers all compete for these connections. Check each site's current status before shortlisting it.
3. **Supplying power is not the same as exporting it.** These connections were studied for a plant pushing power onto the grid. A charging hub draws power from it, which needs a separate load study from the utility, even if the equipment is physically big enough.
4. **Cleaner power is a real option here.** FERC Order 845 allows "surplus interconnection service", and several grid operators offer a "generator replacement" process. Both let new solar, wind or storage reuse an existing connection, so pairing on-site solar and batteries with chargers fits these sites well.
5. **Coal ash and site cleanup.** Ash ponds and contamination may limit which parts of a site can be built on.
6. **Truck counts are modeled, not counted.** FAF5 assigns estimated freight flows to the road network, so it shows corridor demand, not actual stops at a site.

## Idle (not retired) fossil plants: coal, gas and oil

Everything above covers **retired** coal plants. EIA-860M also lists generators that are still on the books but not running. They sit on the "Operating" sheet with one of three statuses:

| Status | EIA definition | How idle |
|---|---|---|
| **OS** | Out of service, not expected to return next calendar year | Most idle. Effectively mothballed |
| **OA** | Out of service, expected to return next calendar year | Temporarily down (repairs, economics) |
| **SB** | Standby/backup: available but not normally used | Runs occasionally (peaks, emergencies) |

From the Sep 2026 release (`scripts/idle_fossil_plants.py`):

| | Units | MW |
|---|---:|---:|
| All idle fossil generators (OS + OA + SB), incl. at plants that otherwise run | 1,800 | 17,842 |
| …of which coal / gas / oil | 22 / 379 / 1,399 | 2,499 / 11,464 / 3,876 |
| Plants where **every** fossil unit is idle | 370 plants | 10,176 |
| …of those, ≥20 MW | 65 plants | 8,514 |
| …≥20 MW, lower 48, ≤5 mi from a 1,000+ trucks/day route | 32 plants | 5,074 |

- **Idle fossil is small next to retired coal.** About 10 GW at fully idle plants, compared with 104 GW of retired coal. Most idle units are small standby diesel generators: 1,295 oil units at SB, 2.9 GW in total.
- Of the ≥20 MW fully idle plants, 16 (3.5 GW) are mainly **OS**, which is the closest to "sitting there doing nothing". 47 (5.0 GW) are mainly **SB**, which still run sometimes, so their grid connection is not entirely free.
- Some sites are industrial or commercial backup generators, such as refineries and data centers ("SC 1 Data Center"). Their connection serves an on-site load, not the bulk grid. Filter by the `sector` column (Electric Utility / IPP rows are the relevant ones: 41 plants, 7.4 GW).
- Another 7.7 GW of idle units sit at plants that still have other fossil units running, for example Big Cajun 2 (LA, 658 MW coal OS) and Merrimack (NH, 346 MW coal OS). These are in `idle_fossil_units.csv` but not in the plant list, because the site's connection is still in use.

Largest fully idle plants (≥20 MW):

| Plant | State | Fuel | Status | Idle MW | Miles to route | Busiest segment ≤10 mi (trucks/day) |
|---|---|---|---|---:|---:|---:|
| Sandy Creek Energy Station | TX | coal | OS | 1,008 | 1.9 | 1,708 |
| Rockingham County CT Station | NC | gas | SB | 978 | 6.1 | 1,709 |
| Middletown | CT | oil | OS | 786 | 2.5 | 3,214 |
| Indian River | FL | gas | OS | 609 | 2.7 | 2,297 |
| Elizabeth River Power Station | VA | gas | SB | 389 | 5.0 | 3,073 |
| MPH Elwood | IL | gas | OS | 384 | 3.7 | 7,939 |
| Fredonia (WA) | WA | gas | SB | 376 | 4.2 | 2,182 |
| NAEA Lakewood LLC | NJ | gas | SB | 288 | 0.2 | 5,362 |
| Louisiana 2 | LA | gas | SB | 175 | 3.5 | 5,924 |
| Hazelton | PA | gas | SB | 172 | 1.2 | 4,953 |

Transmission (`idle_plants_transmission.csv`, the 61 plants in the lower 48 that are ≥20 MW): **27 plants (6.6 GW) have a 230 kV+ line within 1 mile**. 17 have no mapped line, mostly small on-site plants.

## Next layers: charging gaps, community benefit and burden

*Planning notes, Nov 2026. The grid-emissions layer (eGRID and Cambium), the SVI / unemployment / poverty layer and the Feasibility / Climate / Benefit split are now in the dashboard; see "Implementation order" below. The other candidate layers are not built yet.*

The current suitability score answers **"would a hub work here?"** (truck traffic, freight proximity, transmission, capacity, solar, wind). It says nothing about **who benefits** or **who carries the burden**. This section records the reasoning for adding that, and the layers to use.

### Do chargers pull truck routes toward them? Mostly not

Routes follow freight origins and destinations. Carriers plan around driver hours and cost per mile, so a detour of more than a few miles just to charge is expensive. **Chargers follow trucks; trucks don't follow chargers.** That is why truck volume and freight proximity stay the core of the feasibility score. A site with no traffic will sit unused no matter how much the community needs it.

The useful version of the "remote site" idea is **filling gaps on rural corridors**. A heavy electric truck needs to recharge or swap every few hundred miles. Many long-haul corridors cross rural stretches with no heavy-duty charging, and those stretches often run past retired coal plants. So the right metric is **distance to the nearest existing heavy-duty charging or swap site on a busy corridor**, not remoteness. Federal planning follows the same logic: the National Zero-Emission Freight Corridor Strategy (Joint Office / DOE / DOT / EPA, March 2024) starts by building hubs where freight volume is high (2024–2027), then connects them along corridors (2027–2030), then expands to a full network by 2040 [S1].

### What battery swapping changes about the economic case

The proposal is mainly **battery-swap stations**, with plug-in chargers at some of them. Swapping is fast: CATL reports about 5 minutes per heavy-truck swap at its Qiji stations in China, and press reports on fleet deals give 3–5 minutes [S2][S3].

- **Driver spending is not the economic argument.** A driver who is in and out in 5–10 minutes doesn't go shopping in town. Even where trucks plug in for longer, the federally required 30-minute break after 8 hours of driving [S4] is usually spent at the truck stop itself. Don't use local driver spending to justify a site.
- **The economic value comes from the station itself:**
  - **Jobs.** Swap stations need operators, battery handling, maintenance and security. That is more staff than an unattended charger lot.
  - **Tax base.** A coal plant is often the biggest property-tax payer in its county. Rosebud County, MT got $20.0M of its $29.0M property-tax levy in 2018 from one coal plant [S5]. A study of six Illinois counties found annual losses above $2M per county after closures, and coal plant tax revenue was up to 35% of property taxes in some school districts [S6]. RFF's case study of the Huntley plant (Tonawanda, NY), one of the shortlisted sites above, describes the same loss of local revenue [S7]. A capital-heavy swap station on the same parcel puts some of that back. **This is the strongest economic argument.**
  - **Grid revenue from the reused connection.** A swap station keeps a stock of batteries charging slowly, so it works partly as grid storage and can earn grid-services revenue through the plant's existing interconnection.
  - **Lease and land revenue** instead of a vacant, possibly contaminated lot.
- **Swapping depends on fleets.** It only works within one battery standard or a shared one. CATL's network claims compatibility with most mainstream Chinese heavy-truck models [S2], and its first big users are fleets such as J&T Express (5,000 trucks) [S3]. In the US, that makes **nearby fleet depots, distribution centers and intermodal yards** much more important than for generic public charging.

### Traffic burden is small; the routes already exist

The trucks are already on the corridor. A station adds only the short trip from the highway to the site and back. Most retired coal plants sit on industrial land outside town, which limits the local impact. Check one thing per site: **are there homes or schools along the access road?**

On emissions: if the swap network is what lets diesel trucks on that corridor go electric, the community gets cleaner air along a route it already lives with.

### So the community layer is about equity targeting

The routes and their burden are already there. The question is **which of those communities also get the upside**: jobs, restored tax base and cleaner trucks. That matches the just-transition and "energy community" framing: new energy infrastructure goes where the old energy infrastructure left.

### Proposed score structure

| Score | Question | Inputs | How it's used |
|---|---|---|---|
| **Feasibility** (existing) | Will a hub work here? | Truck volume, freight proximity, transmission kV, capacity, solar, wind, **+ charging-gap distance**, **+ nearby fleet depots** | Gate: low-feasibility sites drop out regardless of need |
| **Benefit** (new) | Who gains? | Social vulnerability, unemployment/poverty, Energy Community status, jobs and tax base lost at closure | Prioritizes among feasible sites |
| **Burden** (new) | Who could be harmed? | Air-quality nonattainment, homes/schools near the site access | Flag shown on each site, not weighted into the score |

Show Feasibility against Benefit as a **scatter**, not one blended number. The upper-right group (works well *and* helps a struggling community) is the shortlist. Blending the two hides the trade-off, and a reviewer can't tell why a site ranked high.

### Candidate layers, by priority

| # | Layer | Source | Level | Score |
|---|---|---|---|---|
| 1 | Distance to nearest public or heavy-duty-capable DC fast charger | NREL **Alternative Fuel Stations API** (AFDC) [S8] | Point | Feasibility |
| 2 | **Energy Community** status, coal-closure category | DOE/NETL **IRA Energy Community Data Layers** [S9]; Treasury methodology, updated each May [S10] | Census tract | Benefit |
| 3 | Freight / zero-emission corridor designations | FHWA **Alternative Fuel Corridors** [S11], **National Highway Freight Network** [S12], ZEF Corridor Strategy hubs [S1] | Line | Feasibility |
| 4 | Social vulnerability | CDC/ATSDR **Social Vulnerability Index (SVI)** [S13]. CEJST and EJScreen were removed from federal sites in Jan–Feb 2025; archived copies are at Public Environmental Data Partners [S14][S15] | Census tract / county | Benefit |
| 5 | Unemployment, income, poverty | BLS **LAUS** [S16]; Census **ACS 5-year** [S17]; optionally EIG **Distressed Communities Index** [S18] | County / tract | Benefit |
| 6 | Coal ash (CCR) units and contamination | EPA **Coal Combustion Residuals** program and utility CCR disclosure sites [S19] | Point | Feasibility (constraint) |
| 7 | Commercial electricity rates and demand charges | NREL/OpenEI **Utility Rate Database** [S20] | Utility territory | Feasibility |
| 8 | Grid carbon intensity | EPA **eGRID** subregion emission rates [S21]. More defensible than the county capacity mix, because power flows across a region | eGRID subregion | Context |
| 9 | Air-quality nonattainment | EPA **Green Book** [S22] | County / area | Burden |
| 10 | Freight generators and truck parking | FHWA **Jason's Law** truck parking survey [S23]; warehouse and intermodal locations | Point | Feasibility (higher priority for swapping) |

All of these join to the plant points by census tract, county or distance, so each fits the existing pattern: one script that writes one CSV, which the dashboard picks up.

### Incentive caveats

- **The 30C charger tax credit has ended.** Under IRA, 30C paid up to 30% of charger cost, but only in low-income or non-urban census tracts. That tied incentives directly to the equity layer. The 2025 reconciliation law (P.L. 119-21, "OBBB") ended it for property placed in service after **June 30, 2026** [S24][S25]. Don't count it for new sites.
- **The Energy Community bonus** belongs to the clean-electricity credits (for example on-site solar or storage), not to the chargers. Its availability now depends on technology and construction-start dates under the same law. Check before counting it in a site's economics, and use the layer mainly as a well-defined, official marker of coal-closure communities.

### Grid emissions in the suitability score

The goal: add a **CO₂e per kWh of charge** factor to the score, beside the on-site solar and wind resource.

#### Why not compute it from `county_grid_mix.csv`

1. **The county file counts installed MW, not the energy produced.** Plants run very different shares of the time. Typical US capacity factors are roughly solar ~25%, wind ~35%, nuclear ~90% [S28], and standby gas units far lower. Weighting by capacity makes solar and wind look far bigger than they are and nuclear far smaller. Generation shares would need EIA-923.
2. **Electricity doesn't stay in the county.** The grid balances power across a region, so a charger effectively draws the regional mix. One wind farm in a county doesn't make that county's charging clean. A county-level intensity number would mostly be noise.

#### Better options

| Option | What it is | Verdict |
|---|---|---|
| County capacity mix × lifecycle emission factors | Convert the existing file | Avoid, for the two reasons above |
| **EPA eGRID subregion output emission rate** [S21] | lb CO₂e/MWh from actual generation, for ~26 regions. The standard "location-based" grid factor under the GHG Protocol Scope 2 guidance [S27] | **Step 1.** Free, easy to defend, one spatial join of plant points to eGRID subregion polygons |
| **NREL Cambium long-run marginal emission rate (LRMER)** [S26] | Emissions from the generation that gets built or run because of new load, projected to 2050, with hourly profiles | **Step 2.** Best fit for this project |

Two reasons Cambium fits well:
- **A hub runs 20+ years** while the grid gets cleaner. Today's average undersells the lifetime benefit.
- **Swap stations can choose when they charge.** The batteries charge in the background, so they can charge in clean hours such as midday solar. Hourly marginal rates can show that. Plug-in charging can't do this much, so it's a real advantage for the swapping proposal.

#### From grid intensity to emissions avoided

Grid intensity alone doesn't say whether an electric truck beats diesel. Rough figures, for screening only:

- **Diesel Class 8:** ~10.2 kg CO₂ per gallon [S29] ÷ ~6.5 mpg [S30] ≈ **1.6 kg CO₂/mi** (tailpipe only; adding fuel production raises it further)
- **Electric Class 8:** ~2 kWh/mi [S31] × ~1.1 for charging and battery losses × grid intensity
  - at 400 g/kWh → **~0.9 kg/mi** (about 45% lower than diesel)
  - at 800 g/kWh, a coal-heavy grid → **~1.8 kg/mi** (no better than diesel at the tailpipe)

So on the dirtiest grids, using today's average, the climate benefit can disappear. That's the main reason grid intensity belongs in the score. A combined site metric:

> **CO₂ avoided per day ≈ trucks/day nearby × (diesel kg/mi − electric kg/mi) × miles per truck served**

That combines traffic and grid cleanliness into one real quantity instead of two unrelated percentile ranks. The miles-per-truck term is an assumption (for example, the distance one swap covers), so state it next to the result.

#### How it fits with the on-site solar and wind factors

Keep them as separate factors, but they interact. On-site generation lowers a site's effective intensity (effective ≈ share on-site × on-site intensity + share from grid × grid intensity), and it's worth the most where the grid is dirtiest. Getting the share right needs system sizing, which is beyond a screening score. **Remove the "county renewable %" factor** once grid intensity is in, so the same thing isn't counted twice. Keep the county mix in the detail panel as context.

### Full proposed score

This extends the Feasibility / Benefit / Burden split above with a separate **Climate** group:

| Group | Factors | Role |
|---|---|---|
| **Feasibility** | Truck volume, freight distance, transmission kV, capacity, charging-gap distance, corridor designation, nearby fleet depots, demand-charge rate, coal ash constraint | Gate |
| **Climate** | Grid intensity (eGRID → Cambium), CO₂ avoided per truck-mile, on-site solar, on-site wind | Weighted |
| **Benefit** | SVI, unemployment / poverty, Energy Community status, retired MW (stand-in for lost tax base) | Weighted; plotted against Feasibility |
| **Burden** | Air-quality nonattainment, homes or schools on the access road | Flag only |

### Issues with the current scoring method (`computeScores` in `dashboard/app.js`)

- **Percentile ranks erase magnitude.** 350 vs 900 g/kWh is a 2.5× difference, but percentiles only show which is higher. For physical quantities like grid intensity and CO₂ avoided, scale against fixed limits instead, for example 0–1,000 g/kWh linearly, or anchored to the point where electric stops beating diesel.
- **Correlated factors double-count.** kV and capacity move together, and so do truck volume and freight distance. Four sliders mostly measure two things, which overweights grid access and traffic. Merge each pair, or lower their default weights.
- **Missing data counts as the worst rank.** That's a fair conservative choice. But tract-level layers such as SVI will add more gaps, so also show how many factors each plant actually had data for.

### Implementation order

1. ~~Add the eGRID subregion intensity per plant, compute CO₂ avoided per truck-mile, and drop "county renewable %" from the weights. A new script writes one CSV.~~ **Done:** `scripts/grid_emissions.py` → `plant_grid_emissions.csv`.
2. ~~Split the score into Feasibility / Climate / Benefit / Burden, and add the Feasibility vs Benefit scatter.~~ **Done** in `dashboard/app.js`. Benefit inputs come from `scripts/community.py` → `plant_community.csv`.
3. ~~Add Cambium marginal-emission projections, including the hourly profile for swap-station charging.~~ **Done:** `scripts/cambium.py` → `plant_cambium.csv`, `cambium_hourly_profile.csv`.

#### What was built, and what it shows

**Step 1, eGRID.** Each plant gets its subregion by point-in-polygon on EPA's eGRID2023 subregion shapefile. All 753 sites land inside a polygon. Each plant also gets that subregion's total-output CO₂e rate (`SRC2ERTA`), converted to g/kWh and divided by (1 − grid gross loss), about 4.2%, to give the rate per kWh delivered to the charger. CO₂ avoided per truck-mile = 1.571 kg/mi diesel (10.21 kg/gal ÷ 6.5 mpg) − 2.0 kWh/mi × 1.1 × intensity. So break-even is **≈714 g/kWh delivered**.
- **Today's lower-48 grid already clears break-even everywhere.** The dirtiest subregion in eGRID2023 is MRO East at ≈665 g/kWh delivered. Only Puerto Rico (14 sites, ≈733 g/kWh) is worse than diesel, and only just. The 800 g/kWh example above is therefore pessimistic for the mainland. For the 184 retired plants the median is 428 g/kWh, which saves **0.63 kg/mi, about 40% below diesel**.
- "County renewable %" was never one of the score weights. It has now also been dropped from the thresholds, the table and color-by, and replaced by grid CO₂e. The county mix stays in the detail panel as context.

**Step 2, score groups.** The weights panel now has three groups. Each group score is a weighted average of its factors, scaled 0–100:

| Group | Factors (default weight) | Scaling |
|---|---|---|
| Feasibility | Truck traffic (1), freight proximity (1), transmission kV (1), site capacity (0) | Percentile rank |
| Climate | CO₂ avoided per truck-mile (2), solar (1), wind (1) | CO₂ avoided on a **fixed scale**: 0 at diesel break-even or worse, 100 at a zero-carbon grid. Solar and wind are percentile ranks |
| Benefit | County SVI (1), unemployment % (1), poverty % below 150% of the line (1), fossil MW lost or at risk (1) | SVI is already a national percentile, so it is used as is. The others are percentile ranks |
| Burden | Not mapped yet | Flag only; the detail panel shows it as "not yet mapped" |

- **Suitability score = Feasibility + Climate factors together.** Benefit is kept out of it, as argued above, and plotted against Feasibility in a new full-width scatter.
- **The scatter has a shortlist box** whose edges are the new "Feasibility gate" and "Min benefit score" thresholds (50/50 when unset). With default weights and the eGRID source, **197 of 755 plants** fall in it.
- Grid intensity and CO₂ avoided per mile are a straight-line function of each other, so only CO₂ avoided is weighted, to avoid counting the same thing twice.
- Each plant now shows **how many weighted factors it had data for**: a table column, the detail panel and the export.
- A sidebar selector chooses which emission figure drives CO₂ avoided: eGRID today, Cambium levelized marginal, or Cambium with smart charging.
- Benefit data is CDC/ATSDR SVI 2022 at county level, which also carries ACS unemployment and poverty. It joins on state + county name for 734 of 753 sites. Puerto Rico is in a separate SVI file. Connecticut's 2022 rows are planning regions, not the old counties EIA uses.

**Step 3, Cambium.** NREL Cambium 2024, Mid-case scenario, long-run marginal CO₂e (`lrmer_co2e`, combustion + precombustion), by GEA region and month × hour. Each value is divided by (1 − marginal distribution loss) to give the rate at end use. Years between Cambium's 5-year steps are interpolated linearly and averaged over a **2027–2046 hub life** (undiscounted; `DISCOUNT` in the script changes that). Two figures:
- **Flat:** charging spread over all 24 hours.
- **Smart:** the battery stock charges only in the 12 cleanest hours of each month's average day.

Results:
- **Levelized marginal rates are far below today's averages.** For the retired plants, CO₂ avoided rises from 40% below diesel (eGRID today) to **68% (Cambium flat)** and **73% (smart charging)**.
- **The smart-charging gain is biggest in solar-heavy regions:** CAISO 100 → 54 g/kWh, FRCC 320 → 189, NorthernGrid South 219 → 136. It is small in PJM, NYISO and ISO-NE.
- The detail panel shows each plant's 24-hour profile, with the 12 cleanest hours highlighted.
- Cambium doesn't model Alaska, Hawaii or Puerto Rico, so those 26 plants have no Cambium value and score 0 on that factor when a Cambium source is selected.
- NREL's data catalog (now NLR) was offline in Nov 2026, so the script downloads the full release from Catalyst Cooperative's Zenodo mirror (doi 10.5281/zenodo.18036226).

**"Potential CO₂ avoided (t/day)"** = trucks/day on the busiest segment within 10 mi × kg avoided per mile × 150 mi. It is shown, sortable and usable for color-by, but **not weighted**, because it repeats the truck-traffic factor. Read it as an upper bound for comparing sites, not a forecast.

### Sources for this section

- [S1] Joint Office of Energy and Transportation, *National Zero-Emission Freight Corridor Strategy*, March 2024. https://driveelectric.gov/files/zef-corridor-strategy.pdf
- [S2] CnEVPost, "CATL dual battery system for heavy truck electrification," Oct 2026. https://cnevpost.com/2026/10/20/catl-dual-battery-system-heavy-truck-electrification/ ; Electrive, "CATL unveils new battery solution for eHGVs," Oct 2026. https://electrive.com/2026/10/21/catl-unveils-new-battery-solution-for-ehgvs
- [S3] Electrive, "J&T Express to deploy 5,000 CATL battery-swapping e-trucks," Jul 2026. https://www.electrive.com/2026/07/02/jt-express-to-deploy-5000-catl-battery-swapping-e-trucks/
- [S4] FMCSA, Hours of Service regulations (49 CFR 395.3). https://www.fmcsa.dot.gov/regulations/hours-of-service
- [S5] Montana Legislative Fiscal Division, *Natural Resources: Trends and Risk*, 2020. https://archive.legmt.gov/content/Publications/fiscal/2021-Interim/Jan-2020/Natural-Resources-trends-and-risk-FINAL.pdf
- [S6] "Disparate Local Impacts of Closing Fossil Fuel Power Plants" (Univ. of Illinois Springfield). https://www.uis.edu/sites/default/files/inline-images/04-Disparate%20Local%20Impacts%20of%20Closing%20Fossil%20Fuel%20Power%20Plants.pdf
- [S7] Propp, D. & Look, W., *Energy Transition Case Study: The Huntley Coal Plant in Tonawanda, New York*, Resources for the Future Report 23-15. https://www.rff.org/documents/4227/Report_23-15.pdf
- [S8] NREL, Alternative Fuel Stations API. https://developer.nrel.gov/docs/transportation/alt-fuel-stations-v1/
- [S9] DOE/NETL, IRA Energy Community Data Layers. https://edx.netl.doe.gov/dataset/ira-energy-community-data-layers
- [S10] U.S. Treasury, Energy Community data methodology (V3, Jun 2026). https://home.treasury.gov/system/files/131/EC-Data-Methodology-V3-06122026.pdf
- [S11] FHWA, Alternative Fuel Corridors. https://www.fhwa.dot.gov/environment/alternative_fuel_corridors/
- [S12] FHWA, National Highway Freight Network. https://ops.fhwa.dot.gov/freight/infrastructure/national_network.htm
- [S13] CDC/ATSDR, Social Vulnerability Index. https://www.atsdr.cdc.gov/place-health/php/svi/index.html
- [S14] Harvard EELP, Federal Environmental Justice Tracker: CEJST removed. https://eelp.law.harvard.edu/tracker/ceqs-climate-economic-justice-screening-tool-removed/
- [S15] EDGI, "Trump Removes Access to CEJST, Our New Coalition Restores It." https://envirodatagov.org/?p=11390 ; archived tools at https://screening-tools.com
- [S16] BLS, Local Area Unemployment Statistics. https://www.bls.gov/lau/
- [S17] U.S. Census Bureau, American Community Survey. https://www.census.gov/programs-surveys/acs
- [S18] Economic Innovation Group, Distressed Communities Index. https://eig.org/distressed-communities/
- [S19] U.S. EPA, Coal Ash (Coal Combustion Residuals). https://www.epa.gov/coalash
- [S20] OpenEI, Utility Rate Database. https://openei.org/wiki/Utility_Rate_Database
- [S21] U.S. EPA, eGRID. https://www.epa.gov/egrid
- [S22] U.S. EPA, Green Book (nonattainment areas). https://www.epa.gov/green-book
- [S23] FHWA, Jason's Law Truck Parking Survey. https://ops.fhwa.dot.gov/freight/infrastructure/truck_parking/jasons_law/
- [S24] IRS, FAQs for modification of sections 25C, 25D, 25E, 30C, 30D, 45L, 45W and 179D under P.L. 119-21. https://www.irs.gov/newsroom/faqs-for-modification-of-sections-25C-25D-25E-30C-30D-45L-45W-and-179D-under-public-law-119-21-139-stat-72-july-4-2025-commonly-known-as-the-one-big-beautiful-bill-obbb
- [S25] AFDC, Alternative Fuel Infrastructure Tax Credit. https://afdc.energy.gov/laws/10513
- [S26] NREL, Cambium (long-run marginal emission rates and hourly grid projections). https://www.nrel.gov/analysis/cambium.html
- [S27] GHG Protocol, Scope 2 Guidance (location-based method). https://ghgprotocol.org/scope-2-guidance
- [S28] U.S. EIA, *Electric Power Monthly*, Table 6.07.A (capacity factors by technology). https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_6_07_a
- [S29] U.S. EPA, GHG Emission Factors Hub (diesel CO₂ per gallon). https://www.epa.gov/climateleadership/ghg-emission-factors-hub
- [S30] AFDC, Average fuel economy by major vehicle category. https://afdc.energy.gov/data/10310
- [S31] NACFE, *Run on Less – Electric* (measured Class 8 battery-electric truck energy use). https://nacfe.org/research/run-on-less-electric-depot/

## Data sources

| Data | Source | Used for |
|---|---|---|
| Coal plant capacity, retirement status and dates | U.S. EIA, **Form EIA-860M "Monthly Update to the Annual Electric Generator Report"**, Sep 2026 release. https://www.eia.gov/electricity/data/eia860m/ | Plant lists, MW, retired / planned retirement years (`coal_trucks.gpkg` plant layers) |
| Heavy-truck flows | U.S. DOT FHWA / BTS, **Freight Analysis Framework v5 (FAF5), 2022 highway network assignment**. https://ops.fhwa.dot.gov/freight/freight_analysis/faf/ | Trucks/day per road segment (`faf5_truck_flows_2022_1000plus` layer, segments ≥1,000 trucks/day) |
| Transmission lines | DHS / CISA **HIFLD "Electric Power Transmission Lines"** (ArcGIS feature service, last data edit Sep 2023). https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0 | Line voltage near each retired, idle (≥20 MW) and operating coal plant |
| Solar and wind resource | NASA Langley Research Center **POWER Climatology API** (v2, "RE" community), 2001–2025 annual means. Solar from CERES SYN1deg (~1° grid), wind and temperature from NASA GMAO MERRA-2 (0.5° × 0.625°). https://power.larc.nasa.gov/ | GHI, DNI, clearness index, 10 m / 50 m wind and mean temperature at each plant (`site_resource.csv`) |
| Local grid mix | U.S. EIA-860M (same workbook), every generator with status "operating" | Installed capacity by resource type per county and per state (`county_grid_mix.csv`, `state_grid_mix.csv`) |
| Grid emissions today | U.S. EPA **eGRID2023** (rev 2, Jun 2025) subregion total-output CO₂e rate and grid gross loss; eGRID2023 subregion shapefile. https://www.epa.gov/egrid | `plant_grid_emissions.csv` |
| Marginal emissions, 2025–2050 | NREL **Cambium 2024**, Mid-case, LRMER by GEA region, annual and month × hour; GEA shapefile. https://www.nrel.gov/analysis/cambium.html (files via Zenodo mirror, doi 10.5281/zenodo.18036226) | `plant_cambium.csv`, `cambium_hourly_profile.csv` |
| Social vulnerability, unemployment, poverty | CDC/ATSDR **Social Vulnerability Index 2022**, U.S. county file (ACS 2018–2022). https://www.atsdr.cdc.gov/place-health/php/svi/index.html | `plant_community.csv` |
| Basemap | Esri World Light/Dark Gray Canvas | Dashboard only |

Caveats for the newer layers:
- **Solar and wind are coarse grid-cell averages.** A ~1° solar cell is about 100 km across, so these values work for comparing regions, not for sizing a specific array or turbine. Use NREL NSRDB / WIND Toolkit or a site measurement for that.
- **100 m wind (`wind_100m_ms_est`) is an estimate**, not a NASA product. It extrapolates the 50 m speed with a power law whose shear exponent comes from the 10 m / 50 m pair, clamped to 0.05–0.45.
- **The grid mix is installed capacity, not generation.** A county with a large standby gas plant shows a lot of gas even if that plant rarely runs. Counties with no operating generator of 1 MW or more have no county row: 59 of the 755 dashboard plants, mostly retired sites. The dashboard shows the state mix for those. Generation shares would need EIA-923.

The plant layers in `coal_trucks.gpkg` are rebuilt from the EIA workbook by `scripts/build_coal_plants.py`, which reproduces the original Sep 2026 layers exactly (same 206 operating and 184 retired plants, same MW). The FAF5 truck layer is fixed input and isn't rebuilt.

## Files and reproduction

One command rebuilds everything from the newest EIA-860M release:

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # once
.venv/bin/python update.py
```

`update.py` runs these steps in order (each can also be run on its own):

1. `scripts/fetch_eia.py` finds and downloads the latest monthly workbook into `data/raw/eia860m/` (git-ignored). EIA-860M is cumulative, so only the newest file is needed.
2. `scripts/build_coal_plants.py` → coal plant layers in `coal_trucks.gpkg`, `coal_plants_truck_proximity.csv`, `retired_plants_truck_proximity.csv`
3. `scripts/idle_fossil_plants.py` → `idle_fossil_units.csv`, `idle_fossil_plants.csv`
4. `scripts/fetch_transmission.py` → `retired_plants_transmission.csv`, `idle_plants_transmission.csv`, `coal_plants_transmission.csv`. It queries HIFLD, about 10 minutes the first time. Results are cached in `data/cache/hifld/`, so later runs only query new plants. Use `--skip-transmission` to skip this step.
5. `scripts/summary_stats.py` → `summary_stats.md` (headline numbers, auto-generated)
6. `scripts/fetch_resource.py` → `site_resource.csv` (NASA POWER, cached in `data/cache/nasa_power/`; `--skip-resource` skips it)
7. `scripts/grid_mix.py` → `county_grid_mix.csv`, `state_grid_mix.csv`
8. `scripts/export_trucks.py` → `truck_routes.csv` (the FAF5 layer as CSV with WKT geometry, for the dashboard)
9. `scripts/grid_emissions.py` → `plant_grid_emissions.csv` (eGRID, downloaded once into `data/raw/egrid/`)
10. `scripts/cambium.py` → `plant_cambium.csv`, `cambium_hourly_profile.csv` (Cambium 2024, ~50 MB once into `data/raw/cambium/`)
11. `scripts/community.py` → `plant_community.csv` (CDC SVI, once into `data/raw/svi/`)

`--skip-downloads` skips steps 9–11.

The dashboard (`index.html` + `dashboard/`) has no build step. It reads these CSVs in the browser, so run `python -m http.server 8000` in the repo folder and open http://localhost:8000. See the README for what each script and dashboard feature does.

This document is written by hand. After an update, compare its tables with `summary_stats.md` and copy over any changed numbers. `coal_trucks_conus.png` is a static image from the original analysis and is not regenerated.
