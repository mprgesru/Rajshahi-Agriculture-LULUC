/* Dashboard registry.
   Add a new entry here when a dashboard is ready, and run
   `python scripts/build_site.py` to copy its file into site/<slug>/index.html. */
window.DASHBOARDS = [
  {
    slug: "rajshahi",
    title: "Rajshahi Agricultural Land Transformation Observatory",
    description:
      "Land-cover change, climate variability and water stress across Rajshahi, " +
      "Chapai Nawabganj and Naogaon, 1987–2025. Epoch maps, annual change timing, " +
      "SPI/SPEI drought indices and upazila profiles.",
    tags: ["Land cover", "Climate", "Water stress", "Bangladesh"],
    status: "Live",
    updated: "2026-12-03",
    href: "rajshahi/",
  },
  {
    slug: "next",
    title: "Your next dashboard",
    description:
      "This hub is built to host several dashboards. Add an entry to site/dashboards.js " +
      "and drop the built file in the repository; the card and route are generated automatically.",
    tags: ["Placeholder"],
    status: "Coming soon",
    updated: null,
    href: null,
  },
];
