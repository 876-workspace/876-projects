"""Write the Storage API's OpenAPI document to contracts/openapi.json.

Belongs at apps/storage-api/scripts/export_openapi.py in the 876 monorepo.
Run from apps/storage-api with the service's dependencies installed:

    python -m scripts.export_openapi

It imports the FastAPI app and writes `app.openapi()`, the same document the
running service serves, so discovery reads the Storage endpoints from it.
"""

from __future__ import annotations

import json
from pathlib import Path

from main import create_app

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "contracts" / "openapi.json"


def main() -> None:
    app = create_app()
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps(app.openapi(), indent=2, sort_keys=False) + "\n")
    print(f"Wrote {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
