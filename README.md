# Flick2gether

A private movie room for watching together, with room chat, live camera and microphone tracks, and host-selected media relayed from the host's browser.

## Run locally

```sh
npm install
```

Copy `.env.example` to `.env.local` and set the three LiveKit server values. Keep the API secret on the server; never use a `VITE_` prefix for it.

```sh
npm run dev
```

The host chooses a video, audio file, image, or folder from the room's media panel. Selected files stay in that browser as temporary object URLs. The host's browser captures the playing media and publishes its audio/video tracks to LiveKit; the room server does not receive or store the original files. Folder entries are sorted by relative path and played in sequence.

## Build

```sh
npm run build
```

The current room API is mounted by Vite's development and preview servers. It stores room state in `.local-data/rooms.json` for a single-server prototype. A public deployment needs a persistent, shared room database and a production API host; a static-only site host cannot issue LiveKit tokens or serve the room API.

## Browser notes

- Camera and microphone require a secure origin (`https://` or `localhost`) and user permission.
- Local video/audio relay uses `HTMLMediaElement.captureStream()` (with the WebKit-prefixed variant when available). Browser codec support still determines which selected files can play. Browsers without media-element capture can preview a local file but cannot relay that file to other participants.
- Folder selection uses the non-standard `webkitdirectory` file input attribute. Where a browser does not expose it, select multiple files instead.
- Calls use LiveKit's WebRTC room and server-issued, room-scoped access tokens. The API key and secret remain server-side.
- Reconnection is handled by LiveKit's room client. Real multi-browser calls cannot be verified until valid server credentials are configured.
