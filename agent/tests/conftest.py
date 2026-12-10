import sys
from pathlib import Path

# Lets the tests import netstock_agent without installing it.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
