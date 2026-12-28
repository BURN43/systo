from pathlib import Path
import sys

pkg = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(pkg / "src"))
from app import build_message

built = (pkg / "dist" / "app.txt").read_text().strip()
assert built == build_message("hello from shared"), built
assert "shared" in built
print("pyapp test ok")
