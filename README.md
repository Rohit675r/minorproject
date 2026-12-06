# SmartEnergy

Smart Industrial Energy Monitoring and Optimization System Using IIoT

A workshop operator can follow a simulated motor's electrical load, see when it crosses a power limit, and export its energy and estimated cost. The local classroom demo needs only this Windows laptop.

## Wokwi motor simulator

Open the local simulator folder in VS Code. It contains the ESP32 sketch, circuit diagram, PlatformIO project and Wokwi configuration. Start the API and dashboard using terminals one and two below. Keep the dashboard on MCH-001.

1. From the repository root, build with `backend/.venv/Scripts/python.exe -m platformio run -d simulator`. For a fresh environment install PlatformIO with that interpreter's `-m pip install platformio` command first.
2. In a licensed Wokwi for VS Code session, open the simulator folder as your workspace and choose **F1 → Wokwi: Start Simulator**. The PlatformIO build enables HTTP delivery through the extension's bundled private gateway to host.wokwi.internal:8000. The API stays bound to 127.0.0.1.
3. Rotate the potentiometer connected to GPIO34. Watch the serial monitor for 8.2 A, then 10.0 A. Every five simulated seconds the firmware prints its current, power and JSON. HTTP 201 and a returned reading ID confirm storage. The dashboard shows 5.01 kW then 6.11 kW, with the second reading above the seeded 5.5 kW limit. Stop Wokwi to stop the feed.
4. For browser Wokwi, open an ESP32 template and load sketch.ino and diagram.json. Run the simulation without saving or sharing. The default sketch prints serial JSON. To demonstrate one real Wokwi sample locally without a gateway, copy a single JSON line from the serial monitor. In http://127.0.0.1:8000/docs expand **POST /api/v1/machines/{code}/readings**, select **Try it out**, enter MCH-001, paste the JSON as the request body, then **Execute**. Check the returned ID and compare the new dashboard row. This is a manual transfer per sample. Continuous HTTP delivery requires the private route above.

[Wokwi extension activation](https://docs.wokwi.com/vscode/getting-started) · [Wokwi firmware configuration and networking](https://docs.wokwi.com/vscode/project-config)

## Separate fallback: browser load controls

Start the API and dashboard using terminals one and two below. Open http://127.0.0.1:5173/#simulator and select the machine above **Load simulator**. Move **Motor current** or click **8.2 A preset**. Click **Send one reading** to store a five-second simulated interval. Select **Start streaming**, click **10 A preset** and wait five seconds. At 415 V and power factor 0.85 the preview rises from 5.01 to 6.11 kW. With the seeded 5.5 kW limit, the stored receipt and dashboard history show an alert. Click **Pause streaming**, then refresh to see that history persists. Changing machine or closing the page stops its stream. The Python script is an optional separate producer.

In the Wokwi diagram, rotate the potentiometer wired to GPIO34 to select 0–20 A. The sketch prints the selected current, power and matching JSON packet every five seconds. See the gateway notes below for optional API delivery.

## Run the demo on Windows

Open three PowerShell terminals in the project folder. On this checkout the Python environment and Node packages already exist. For a fresh checkout, run `py -m venv backend/.venv`, then `backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt`. In the frontend folder run `npm.cmd ci`.

1. In terminal one, start the API.

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

   Visit http://127.0.0.1:8000/api/v1/health for service status or http://127.0.0.1:8000/docs for the interactive API. Startup seeds MCH-001 and creates backend/smartenergy.db. Existing history survives restarts.

2. In terminal two, start the dashboard.

   ```powershell
   cd frontend
   npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
   ```

   Open http://127.0.0.1:5173. Select MCH-001. Under **Edit machine settings**, check that the limit is 5.5 kW and the tariff is ₹8/kWh. Both are adjustable demonstration values. Changing them affects future samples.

3. In terminal three, run one normal interval and one high-load interval.

   ```powershell
   backend/.venv/Scripts/python.exe simulator/demo.py
   ```

   Watch the graph for ten seconds. At 8.2 A the motor draws 5.01 kW. At 10 A it draws 6.11 kW and the dashboard flags the reading. Select **Export CSV** to inspect every stored interval. Repeat runs append history. Add `--loop` for continuous readings or `--machine MCH-002` after registering that code in the dashboard. Stop a running terminal with Ctrl+C.

## How one reading travels

The simulator represents five seconds of operation at a known current. It posts voltage, current, power factor and interval duration to `POST /api/v1/machines/{code}/readings`. The backend validates the measurement, looks up that machine's settings, calculates power and records the result in SQLite. React requests updated history every two seconds. Hover over a bar for its power or read the table for exact values. The dashboard shows the last 30 intervals in the chart and 100 in the table. Totals and CSV cover the machine's entire history.

## Verification

From backend run `.\.venv\Scripts\python.exe -m unittest -v test_monitor`. Tests use temporary databases. From frontend run `npm.cmd run build` and `npm.cmd run lint`. If the dashboard reports a connection error, open the health URL and check that frontend/.env, if present, points VITE_API_URL at http://127.0.0.1:8000.

[Project report, evidence collection and viva](docs/report.md)

## Wokwi browser networking

Use an Arduino ESP32 project with simulator/sketch.ino and simulator/diagram.json. The sketch prints the same JSON packets at 115200 baud in serial-only mode. For end-to-end classroom delivery, use the local Python simulator. Browser Wokwi requires an API reachable from its gateway. The default public gateway cannot reach this laptop's localhost. If a supported Private Gateway is already available, enable it in Wokwi and set sendToApi to true to use host.wokwi.internal. HTTP 201 confirms a stored sample. The ESP32 files are supplied as an untested integration example. [Wokwi networking guide](https://docs.wokwi.com/guides/esp32-wifi)

## Implementation scope

The Phase 1 README proposed MQTT, WebSocket and Docker. This classroom implementation uses HTTP, React polling and Python's built-in SQLite driver. It runs locally without a broker, container runtime or external service. The database schema is created on startup. A future schema change would require a migration.
