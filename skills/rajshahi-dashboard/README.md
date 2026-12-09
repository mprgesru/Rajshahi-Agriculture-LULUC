# rajshahi-dashboard skill

Reusable end-to-end build for the Rajshahi Agricultural Land Transformation
Dashboard.

```bash
python skills/rajshahi-dashboard/scripts/run.py --all
```

- `SKILL.md` — when to use, inputs, commands, outputs, caveats
- `scripts/run.py` — orchestrates all pipeline stages, the app build and the hub

The pipeline itself lives in `src/rj/`; this skill only sequences it, so the code
stays in one place and remains importable by other tools.
