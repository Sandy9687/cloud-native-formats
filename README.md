# Cloud-native geospatial formats: how many bytes does a small question cost?

Public GIS data is more and more often published as plain files on cloud storage. Software reads just the bytes it needs with HTTP range requests. Whether that works well depends on how the file is laid out inside. This project measures it. The same data is served in different layouts from a small server that counts every request and byte, and each layout is asked the same small questions.

Live page: https://sandy9687.github.io/projects/cloud-native-formats/

## Data (all public, no login)

- USGS 3D Elevation Program, 1/3 arc-second (about 10 m) elevation tile n45w107, from The National Map staged products on Amazon S3 (428 MB, published as a Cloud Optimized GeoTIFF).
- Sheridan County parcels (Sheridan County Assessor's Office and GIS Department) and Laramie County parcels (Laramie County Planning, unincorporated county), public ArcGIS feature services. Only the parcel number and net acres are requested, so owner names and mailing addresses are never downloaded.

## Open `cloud_native.ipynb`

The notebook has 11 sections. Each one explains what it does, why, and how:

1. Setup
2. A byte-counting HTTP server (`range_server.py`, run as a separate process)
3. Get the data
4. Two layouts of the same elevation tile (the USGS COG and a strip copy with identical pixels and compression)
5. Raster test: three small questions, two layouts
6. The same reads against the real USGS server
7. Four vector files of the same parcels (GeoJSON, FlatGeobuf, GeoParquet in download order, GeoParquet sorted along a Hilbert curve)
8. Vector test: parcels in three small boxes
9. A static STAC catalog, validated and searched
10. Figures and map
11. Save results for the web page

## Main results (run of 22 December 2026)

- **Elevation:**
  - A 1/16-size preview of the whole tile cost 1.5 MB in 3 requests from the COG, against 38.6 MB in 661 requests from the strip copy (25 times more).
  - A 1 km window at full resolution cost 1.3 MB from the COG and 2.8 MB from the strip copy.
  - The elevation under 25 scattered parcels cost 6.8 MB from the COG and 1.2 MB from the strip copy, because each point needs a whole 512 x 512 COG tile.
- **The real USGS server:** both reads ran against the file on Amazon S3 (2.7 and 1.4 seconds on this run; network times vary) and matched the local results exactly.
- **Parcels (35,882 in total):**
  - GeoJSON had to be downloaded whole (51 MB) for every question.
  - FlatGeobuf downloaded the least for every box (0.3 to 4.5 MB) but used 10 to 19 requests.
  - Hilbert-sorted GeoParquet downloaded 2.0 to 8.2 times less than the same file in download order, with 4 to 7 requests.
  - All four formats returned identical parcels for every box.
- **STAC:** a two-item static catalog passed the official schema checks. Its elevation item points to the COG on the USGS server rather than a copy.

## Run

```
pip install -r requirements.txt
jupyter nbconvert --to notebook --execute --inplace cloud_native.ipynb   # or run the cells in VS Code
```

No login or key is needed. The downloads go to `data/raw/` and the test files to `data/serve/`; git ignores both (about 1.3 GB).

## Outputs (`outputs/`)

- `raster_benchmark.csv`, `vector_benchmark.csv`, `raster_layouts.csv`, `vector_file_sizes.csv`, `usgs_s3_check.csv`, `summary.json`
- `stac/`: the static catalog. The parcel assets point to files in `data/serve/`, which the notebook creates.
- `map_cog_tiles.png`, `map_rowgroups.png`, `fig_raster_bytes.png`, `fig_vector_bytes.png` (each also as `.webp`)

## Limits

- Bytes and request counts are exact. Times are on one machine with no network delay, so they understate the cost of many small requests.
- The results describe these files and these questions. Other tile sizes, row-group sizes or compression settings would change the numbers.
- The 1/16 preview differs slightly between layouts (median 2.1 m) because the COG uses the reduced copy stored in the file, while the strip copy is sampled from full resolution.
