# Frontend

This folder contains a lightweight brutalist frontend built with plain HTML, CSS, and JavaScript.

This frontend is totally vibe coded, so anyone checking it should know that upfront.

## Run it

1. Start the FastAPI backend on a free port, for example `8889`.

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8888
```

2. Keep the Spotify redirect URI as it is:

```powershell
	$env:SPOTIFY_REDIRECT_URI = "http://127.0.0.1:8888/callback"
```

3. Run the frontend proxy server on `8889`:

```powershell
python frontend/server.py
```

4. Open `http://127.0.0.1:8889` in your browser.

## Notes

- The frontend uses the existing backend routes: `/login`, `/callback`, `/`, `/playlist/tracks/{playlist_id}`, and `/playlist/tracks/roast/{playlist_id}`.
- No backend source files are modified.
- The UI is intentionally brutalist: heavy borders, high contrast, and no UI library.
- `8888` stays reserved for the backend and OAuth callback, while `8889` serves the frontend proxy.
