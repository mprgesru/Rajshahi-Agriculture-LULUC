.PHONY: help env aoi climate land dashboard all serve clean

PY := .venv/bin/python
export PYTHONPATH := src

help:
	@echo "Rajshahi Agricultural Land Transformation Observatory"
	@echo ""
	@echo "  make env        create the Python 3.12 environment"
	@echo "  make aoi        build study-area boundaries and the 1 km grid"
	@echo "  make climate    CHIRPS rainfall + ERA5-Land temperature + indices"
	@echo "  make land       Landsat composites, classification, transitions"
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

all: aoi climate land

serve:
	$(PY) -m http.server 8000

clean:
	rm -rf data/processed data/dashboard/lulc data/dashboard/series
