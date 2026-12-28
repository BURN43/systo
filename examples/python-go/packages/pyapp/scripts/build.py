from pathlib import Path
import sys

pkg = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(pkg / "src"))
from app import build_message

shared = (pkg.parent / "shared" / "dist" / "greeting.txt").read_text()
out = pkg / "dist" / "app.txt"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(build_message(shared) + "\n")
print(f"built {out.relative_to(pkg)}")
