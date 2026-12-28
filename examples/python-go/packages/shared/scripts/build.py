from pathlib import Path
import sys

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "src"))
from greeting import greeting

out = root / "dist" / "greeting.txt"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(greeting() + "\n")
print(f"built {out.relative_to(root)}")
