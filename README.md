# Flick2gether

A private movie room for watching together, with room chat, live camera and microphone tracks, and host-selected media relayed from the host's browser.

## Run locally

```sh
npm install
```

Copy `.env.example` to `.env.local` and set the LiveKit server values to enable calls. Local room state uses `.local-data/rooms.json` unless the Supabase values are also configured. Keep all secret keys server-side; never use a `VITE_` prefix for them.

```sh
npm run dev
```

The host chooses a video, audio file, image, or folder from the room's media panel. Selected files stay in that browser as temporary object URLs. The host's browser captures the playing media and publishes its audio/video tracks to LiveKit; the room server does not receive or store the original files. Folder entries are sorted by relative path and played in sequence.

## Build

```sh
npm run build
```

## Deploy to Vercel

Vercel serves the frontend statically and runs the catch-all `/api/*` route as a serverless function. Room state must use shared persistent storage there; the local JSON file is only for development.

1. Create a Supabase project and apply [`supabase/migrations/20261209000000_flick_rooms.sql`](supabase/migrations/20261209000000_flick_rooms.sql) in its SQL editor (or with the Supabase CLI).
2. In Vercel Project Settings → Environment Variables, add `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. Use the new `sb_secret_...` key from Supabase; keep it server-side.
3. Add `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` to Vercel as well if you want camera, microphone, and local-file tracks in rooms.
4. Redeploy the Vercel project.

The Supabase table stores room metadata, access-token hashes, participant state, chat, and playback state. It does not store movie files. Per-room updates use a version check to avoid overwriting a concurrent room change.

## Browser notes

- Camera and microphone require a secure origin (`https://` or `localhost`) and user permission.
- Local video/audio relay uses `HTMLMediaElement.captureStream()` (with the WebKit-prefixed variant when available). Browser codec support still determines which selected files can play. Browsers without media-element capture can preview a local file but cannot relay that file to other participants.
- Folder selection uses the non-standard `webkitdirectory` file input attribute. Where a browser does not expose it, select multiple files instead.
- Calls use LiveKit's WebRTC room and server-issued, room-scoped access tokens. The API key and secret remain server-side.
- Reconnection is handled by LiveKit's room client. Real multi-browser calls cannot be verified until valid server credentials are configured.
