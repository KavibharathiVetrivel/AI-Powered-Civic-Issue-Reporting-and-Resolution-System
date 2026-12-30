# Smart Panchayat – XAMPP + MySQL + Flask

This build implements the requested citizen → AI classification → nearest-worker → admin monitoring workflow.

## Citizen
- Basic registration and login.
- **New Complaint** opens as a modal popup.
- Green microphone for voice complaint.
- Voice recording is sent to **multilingual Whisper** for automatic language detection and speech-to-text; no language dropdown is required.
- Supports multilingual speech including English, Tamil, Hindi, Telugu, Malayalam and Kannada when the Whisper model is installed.
- Voice guidance speaks each major step: start complaint, voice listening, location detected, camera capture, AI classification and automatic assignment/submission.
- GPS starts automatically when the complaint modal opens.
- Issue photo is **mandatory and camera-only**; there is no gallery/file-upload control for the citizen complaint.
- MobileNet analyzes the captured image. Strong civic mappings ensure a streetlight/lamp/power-pole image is routed to **Electricity**, while faucet/pipe/tank/water images are routed to **Water Supply**.
- Image result is combined with complaint text to determine the final department.
- Nearest available worker with GPS in that department is assigned automatically.
- Complaints can be tracked from the citizen dashboard.

## Automatic assignment
1. Citizen submits a complaint with GPS and a camera photo.
2. Image classification produces visual labels.
3. The application combines image labels and complaint text to identify the department.
4. Available workers in that department are checked.
5. Haversine GPS distance is calculated.
6. The nearest available worker is assigned automatically and changed to Busy.
7. If nobody is available, the complaint remains Pending.
8. When a worker becomes available, the nearest pending complaint in that worker's department is assigned automatically.
9. After a worker resolves a complaint, the worker becomes Available and the next nearest pending complaint is considered automatically.

## Worker
- Login with the username/password created by Admin.
- Update GPS location.
- Set Available / Busy.
- View assigned complaints.
- Resolve complaints with proof image.
- After resolving, automatically receive the next nearest pending complaint when one exists.

## Admin
- Admin is **monitoring only**.
- View complaint status, department, citizen, worker and locations.
- **Add Worker** is the only management action.
- There is no manual complaint assignment screen/button.
- Fixed demo credentials:
  - Username: `admin`
  - Password: `admin123`
- `app.py` repairs/resets this demo admin account before admin login, which fixes old/corrupted admin-password records after importing an older database.

## XAMPP setup
1. Start **Apache** and **MySQL** in XAMPP.
2. Open `http://localhost/phpmyadmin`.
3. Import `database.sql`.
4. Database name: `smart_panchayat`.
5. Default XAMPP MySQL settings in `app.py`: host `127.0.0.1`, port `3306`, user `root`, empty password.
6. If your MySQL root password is different, update the `DB` dictionary in `app.py`.

## Python setup
Use a current Python version supported by the installed packages and run:

```powershell
python -m pip install -r requirements.txt
python app.py
```

Open:

`http://127.0.0.1:5000`

### Multilingual voice engine
`faster-whisper` is used for language-independent microphone transcription. On the first voice request, the `base` Whisper model may be downloaded automatically and cached locally; the first transcription can therefore take longer.

If `faster-whisper` is unavailable, the browser Web Speech API is used as a fallback. The primary path is Whisper because it can automatically detect the spoken language without a language dropdown.

## Browser permissions
- **Camera:** allow camera permission. Use Chrome/Edge on `localhost` or HTTPS.
- **Location:** allow location permission. GPS is required for automatic nearest-worker assignment.
- **Microphone:** allow microphone permission.

## Project structure
- `app.py` – Flask application, MySQL operations, authentication, multilingual transcription, image/department logic and automatic worker assignment.
- `database.sql` – MySQL database/tables.
- `templates/` – Citizen, Worker, Admin and login pages.
- `static/css/style.css` – UI styling.
- `static/js/main.js` – common modal/UI functions.
- `static/uploads/` – runtime complaint/proof/temporary voice files.


## Bilingual voice assistant, duplicate detection & offline complaints
- The **New Complaint** voice assistant works in **English and Tamil**: a
  language toggle in the modal switches the spoken guidance, the text-to-speech
  voice, the browser speech-recognition fallback, and the hint sent to the
  server's Whisper transcription.
- **Duplicate complaints are blocked.** Before saving, the server compares the
  new complaint's text and GPS point against the citizen's still-open
  (Pending/Assigned) complaints (text similarity + distance in metres). If it
  matches, the complaint is **not** re-inserted — the citizen instead sees
  "Duplicate complaint: this issue is already registered as CMP-...". The same
  check also runs live in the browser (and against the offline queue) as the
  citizen types, so it works with no network too.
- **Offline-first submission.** A service worker + IndexedDB queue let the
  citizen complete an entire complaint (voice, GPS, camera photo) with zero
  connectivity. It's saved on the device first; the moment the network
  returns it is POSTed automatically to the Flask server, which stores it in
  the MySQL database (retried safely via a unique `client_ref`, so a flaky
  connection can never create two rows for one complaint).

## Latest corrections
- Complaint location now auto-detects and displays an OpenStreetMap map with a marker, coordinates, and reverse-geocoded address.
- Image routing is deterministic for common civic objects: **street light/lamp -> Electricity**, **dustbin/garbage bin -> Sanitation**, **water pipe/tap/pump/tank -> Water Supply**.
- Image classification is given priority over conflicting complaint words when a distinctive civic object is detected.
- MobileNet top-10 labels are checked for better recognition of common street-light and dustbin labels.

## AI civic-issue verification (new)
When the citizen captures the photo, the app now decides **before submission** whether it is a genuine civic issue:

1. **Live check** - right after capture the photo is sent to `/citizen/analyze_image`. If it is not a civic issue
   (selfie, pet, food, indoor object, screenshot, blurry/blank photo...) the AI shows the reason, the **Submit button
   stays disabled** and the citizen must retake the photo.
2. **Authoritative check on submit** - `/citizen/submit` re-verifies the photo on the server. A non-civic photo returns
   HTTP 422 `not_civic` and **nothing is saved** (no photo, no row, no worker claimed). This cannot be bypassed from the browser.
3. **Department** - for a genuine issue, the AI picks one of the 8 departments from the photo; the nearest available
   worker of that department is then assigned as before.

### Enabling the vision AI (recommended)
Set your Anthropic API key before starting the app (the key is read from the environment, never stored in code):

```powershell
$env:ANTHROPIC_API_KEY = "sk-ant-..."
# optional: choose another vision-capable model (default claude-haiku-4-5-20251001)
$env:CIVIC_AI_MODEL = "claude-haiku-4-5-20251001"
python app.py
```

Without a key (or when the API is unreachable) the app falls back to the on-device **MobileNet** labels. That fallback is
weaker: MobileNet has no "pothole"/"garbage pile" class, so those photos are accepted only if the complaint text also
mentions a civic keyword, and labels sent by the browser can be forged.

**Offline:** a complaint captured offline is checked only with the on-device model; when it syncs, the server AI
verifies it and, if it is not a civic issue, drops it from the queue and shows a notice.

Tunables in `app.py`: `CIVIC_MIN_CONFIDENCE`, `CIVIC_AI_MODEL`, `NON_CIVIC_LABELS`.

## Stronger duplicate prevention (new)
In addition to the existing rules (near-identical text, similar text nearby, same photo hash), a complaint is now a
duplicate when an **open (Pending/Assigned) complaint of the same department exists within 20 m** (`DUP_SAME_SPOT_M`),
even if the wording and photo differ. The rule is mirrored in `static/js/offline-queue.js` so it also warns offline.
The check and the insert now run under a lock (`_SUBMIT_LOCK`) so two simultaneous submissions cannot both slip through.

## Indoor photos are rejected (fix)
A ceiling, room light, ceiling fan, tap/sink, furniture or any indoor / private-property photo is **never** treated as a
civic issue, even though a light or tap would be one outdoors.
- **Vision AI:** must first report `setting = outdoor_public`; `indoor` or `unclear` => rejected, whatever the typed text says.
- **Fallback / on-device (MobileNet):** accepted only with OUTDOOR evidence (street lamp/pole, road, dumpster, or a bin/tap
  together with an outdoor scene) and rejected if any INDOOR label is in the top 5 (lampshade, bulb, sink, couch...).
  Complaint text alone can no longer make a photo civic. Tune the lists `INDOOR_LABELS`, `OUTDOOR_OBJECTS`,
  `CONTEXT_OBJECTS`, `OUTDOOR_SCENE` in `app.py` (mirrored in `citizen_dashboard.html`).

## Photo upload + several issues in one photo (new)
- The complaint form now has an **Upload Photo** button next to the camera. The chosen image is shrunk to <=1600 px JPEG in the
  browser and goes through exactly the same AI check as a camera photo (indoor / non-civic photos are rejected).
- **One photo can hold several civic issues.** The vision AI lists every distinct problem it can see (max 5) with its
  department, e.g. *garbage pile -> Sanitation, pothole -> Roads & Infrastructure, dark streetlight -> Electricity*.
  The citizen sees a checklist (all ticked; untick any they do not want to report) and on submit **one complaint is created
  per department**, each assigned to the nearest available worker of that department. Two problems of the same department
  (e.g. two potholes) are merged into one complaint. For multi-issue photos the stored description is prefixed with the
  issue name, e.g. `[pothole] <citizen text>`.
- **Duplicates** are checked per department: the same photo/location only blocks the department that is already registered;
  new departments in that photo are still filed and the reply says which ones were skipped. Retrying the same submission
  (offline queue / dropped network) never creates extra rows (`client_ref`, `client_ref-xxxxxx` per department).
- Without an `ANTHROPIC_API_KEY` the MobileNet fallback can also return several departments, but it is only a rough guess -
  use the API key for reliable multi-issue detection.
- Note: an uploaded photo is filed at the location shown on the map (GPS / dragged pin), not the place the photo was taken.
  Ask citizens to stand at the issue or drag the pin to it before submitting.
