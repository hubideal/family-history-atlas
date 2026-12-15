"""Geocode a one-time genealogy place list, keeping the original CSV unchanged.

Run from the directory containing Geocoding Data_updated.csv.
Install: python -m pip install geopy pandas
Pilot: python geocode_locations.py --limit 10
Full run: python geocode_locations.py --all

Public Nominatim policy:
https://operations.osmfoundation.org/policies/nominatim/
One machine/thread; cached; no private data; no recurring bulk jobs.
"""
import argparse
import json
import time
from pathlib import Path

import pandas as pd


def atomic_write(path, data):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(data, encoding="utf-8")
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("Geocoding Data_updated.csv"))
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--limit", type=int, default=10, help="Maximum new requests (default: 10)")
    modes.add_argument("--all", action="store_true", help="Complete the one-time batch")
    args = parser.parse_args()
    if args.limit < 0:
        parser.error("--limit must be nonnegative")

    folder = args.input.resolve().parent
    cache_path = folder / "geocode_cache.json"
    output = folder / "locations_geocoded.csv"
    review = folder / "locations_geocode_review.csv"
    df = pd.read_csv(args.input, dtype=str, keep_default_na=False)
    required = {"place_raw", "place_clean", "event_count", "status", "notes"}
    if not required.issubset(df.columns):
        raise ValueError(f"Missing columns: {required - set(df.columns)}")
    df["place_clean"] = df["place_clean"].str.strip()
    eligible = ~df["status"].str.startswith("Needs review") & df["place_clean"].ne("")
    places = list(dict.fromkeys(df.loc[eligible, "place_clean"]))
    cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    pending = [p for p in places if p not in cache]
    targets = pending if args.all else pending[:args.limit]

    def export():
        rows = []
        for ok, place, status in zip(eligible, df["place_clean"], df["status"]):
            if not ok:
                row = {"geocode_status": "needs_review"}
            else:
                row = dict(cache.get(place, {"geocode_status": "pending"}))
            row["precision_hint"] = status if status.startswith("Broad") else row.get("matched_type", "")
            rows.append(row)
        fields = ["latitude", "longitude", "matched_place", "matched_type",
                  "matched_country", "matched_region", "geocode_status", "precision_hint"]
        results = pd.DataFrame(rows, index=df.index).reindex(columns=fields)
        combined = pd.concat([df, results], axis=1)
        combined.to_csv(output, index=False)
        combined.loc[combined["geocode_status"] != "matched"].to_csv(review, index=False)
        print("\n" + combined["geocode_status"].value_counts().to_string())
        print(f"Saved {output.name} and {review.name}")

    print(f"{len(df)} original rows; {len(places)} eligible unique places; "
          f"{len(pending)} uncached; {len(targets)} to look up.")
    if not targets:
        export()
        return

    from geopy.geocoders import Nominatim
    from geopy.exc import GeocoderServiceError
    geocoder = Nominatim(user_agent="roots-and-routes-personal-genealogy-geocoder/1.0",
                         timeout=20)
    try:
        for i, place in enumerate(targets, 1):
            try:
                hit = geocoder.geocode(place, exactly_one=True, addressdetails=True, language="en")
            except GeocoderServiceError as exc:
                print(f"\nService error at {place}: {exc}. Stopping; cached results preserved.")
                break
            if hit is None:
                cache[place] = {"geocode_status": "not_found"}
            else:
                raw = hit.raw
                address = raw.get("address", {})
                cache[place] = {
                    "latitude": hit.latitude, "longitude": hit.longitude,
                    "matched_place": hit.address,
                    "matched_type": raw.get("addresstype", raw.get("type", "")),
                    "matched_country": address.get("country", ""),
                    "matched_region": address.get("state", address.get("region", "")),
                    "geocode_status": "matched",
                }
            atomic_write(cache_path, json.dumps(cache, ensure_ascii=False, indent=2))
            print(f"[{i}/{len(targets)}] {place} -> {cache[place]['geocode_status']}", flush=True)
            if i < len(targets):
                time.sleep(1.5)
    except KeyboardInterrupt:
        print("\nInterrupted; cached results preserved.")
    finally:
        export()


if __name__ == "__main__":
    main()
