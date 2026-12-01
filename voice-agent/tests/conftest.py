import sys
from pathlib import Path

# The service is a flat set of modules next to bot.py.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
