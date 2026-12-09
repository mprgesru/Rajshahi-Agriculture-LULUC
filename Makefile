.PHONY: help env aoi climate land annual site all serve clean

PY := .venv/bin/python
export PYTHONPATH := src

help:
	@echo "Rajshahi Agricultural Land Transformation Observatory"
	@echo ""
	@echo "  make env        create the Python 3.12 environment"
	@echo "  make aoi        build study-area boundaries and the 1 km grid"
	@echo "  make climate    CHIRPS rainfall + ERA5-Land temperature + indices"
	@echo "  make land       Landsat composites, classification, transitions"
	@echo "  make annual     Annual change detection (change year/type)"
	@echo "  make context    Terrain and population context (DEM, WorldPop)"
	@echo "  make app        Prepare the new dashboard app (data, tiles, libs)"
	@echo "  make site       Assemble the static hub site for publishing"
	@echo "  make all        aoi -> climate -> land"
	@echo "  make serve      serve the dashboard at http://localhost:8000"
	@echo "  make clean      remove generated data (not raw downloads)"

env:
	uv venv --python 3.12 .venv
	uv pip install --python $(PY) -r requirements.txt

aoi:
	$(PY) -m rj.aoi

climate:
	$(PY) -m rj.climate

land:
	$(PY) -m rj.landsat

annual:
	$(PY) -m rj.annual

context:
	$(PY) -m rj.context

app:
	$(PY) scripts/build_app.py

site:
	$(PY) scripts/build_site.py

all: aoi climate land

serve:
	$(PY) -m http.server 8000

clean:
	rm -rf data/processed data/dashboard/lulc data/dashboard/series
