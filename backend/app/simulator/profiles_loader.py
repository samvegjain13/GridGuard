from pathlib import Path
from typing import Dict, Any
import yaml

PROFILES_DIR = Path(__file__).parent / "profiles"


def load_all_profiles() -> Dict[str, Dict[str, Any]]:
    profiles: Dict[str, Dict[str, Any]] = {}
    if not PROFILES_DIR.exists():
        return profiles

    for yaml_file in PROFILES_DIR.glob("*.yaml"):
        with open(yaml_file, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}
            appliances = data.get("appliances", {})
            profiles.update(appliances)
    return profiles
