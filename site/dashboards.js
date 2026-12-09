/* Dashboard registry.
   Add a new entry here when a dashboard is ready, and run
   `python scripts/build_site.py` to copy its files into site/<slug>/ */

window.DASHBOARDS = [
  {
    slug: "land-transformation",
    title: "Rajshahi Agricultural Land Transformation Dashboard",
    description:
      "Land-cover change, change timing, district and upazila profiles, climate and " +
      "water stress, and terrain/population drivers for Greater Rajshahi, 1987–2025. " +
      "Built with D3 and Plotly, with English and Bangla interfaces.",
    tags: ["Land cover", "Climate", "Drivers", "Bangladesh"],
    status: "Live",
    updated: "2026-12-09",
    href: "land-transformation/",
  },
  {
    slug: "rajshahi",
    title: "Rajshahi Agricultural Land Transformation Observatory",
    description:
      "The original standalone edition: epoch maps, annual change timing, SPI/SPEI " +
      "drought indices and upazila profiles, published as a single HTML file.",
    tags: ["Land cover", "Climate", "Standalone"],
    status: "Live · legacy",
    legacy: true,
    updated: "2026-12-03",
    href: "rajshahi/",
  },
];
