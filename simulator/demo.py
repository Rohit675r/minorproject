"""Send two five-second simulated intervals to the local SmartEnergy API."""
import argparse
import json
from time import sleep
from urllib.request import Request, urlopen
from urllib.error import URLError


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--machine", default="MCH-001")
    parser.add_argument("--loop", action="store_true")
    args = parser.parse_args()
    url = "http://127.0.0.1:8000/api/v1/machines/" + args.machine + "/readings"
    while True:
        for amps in (8.2, 10.0):
            print(f"Simulating 415 V at {amps} A for five seconds...", flush=True)
            sleep(5)
            payload = dict(voltage=415, current=amps, pf=0.85, seconds=5)
            req = Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
            with urlopen(req, timeout=8) as result:
                row = json.load(result)
            print(f"#{row['id']} {row['kw']:.2f} kW / limit {row['limit_kw']} kW: " +
                  ("OVER LIMIT" if row["alert"] else "normal"), flush=True)
        if not args.loop:
            return


if __name__ == "__main__":
    try:
        main()
    except URLError as error:
        raise SystemExit(f"Reading failed. Check the API and machine code. {error}")
