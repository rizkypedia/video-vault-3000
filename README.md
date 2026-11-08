# Video Vault 3000

Private Next.js / Material UI movie library, SQLite accounts and catalog, and FFmpeg playback. Requires Node 25 and FFmpeg/ffprobe.

## Development

```sh
nvm use 25
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:3000, choose the initial administrator credentials, then use **Admin → Synchronize**. No default account or automatic indexing is created. The default source is `~/Videos`; source files are never edited. Account and catalog state lives in `data/vault.sqlite`.

Optional environment variables:

- `MEDIA_ROOTS`: JSON array of `{ "id": "videos", "label": "Videos", "path": "/absolute/path" }`. IDs must remain stable. Additional disks need separate entries and read-only container mounts.
- `DATA_DIR`: persistent writable state directory.
- `CONVERSION_DIR`: separate writable temporary conversion directory. Docker uses its own `/conversion` volume.
- `MAX_CONVERSIONS`: active FFmpeg limit, default 2.
- `MAX_TEMP_BYTES`: combined temporary output budget, default 10 GiB.

Use one Node server process per data volume. SQLite serializes account mutations and catalog commits; a leased database lock rejects concurrent scans. Next.js must run using the Node runtime, not Edge or static hosting.

## Docker / LAN

```sh
test -d "${VIDEO_SOURCE:-$HOME/Videos}" && test -r "${VIDEO_SOURCE:-$HOME/Videos}"
docker compose up --build -d
```

The host home directory is resolved by Compose. A missing source is an error (`create_host_path: false`). Defaults bind to loopback. For LAN access set `LAN_BIND_IP` to the host's private LAN address and restrict port 3000 to your LAN in the host firewall. Do not forward the port or expose it publicly. Use HTTPS through a local reverse proxy if desired. `VIDEO_SOURCE` overrides the host source folder. Keep the named `vault-data` volume when replacing containers.

## Media

Exact layout: `root/category/movies/movie/movie.mp4`, with optional `movie_info.json`, `movie_cover.jpeg`, `movie_subtitle.srt`; category artwork is `category_image.jpeg`. Supported extensions: mkv, mpeg, wmv, flv, m4v, mp4. Writer, cast and genres are arrays of strings. Refer to `docs/spec.md` for validation rules. Unavailable roots fail scans without replacing the catalog; invalid individual movies are skipped and reported.

Playback probes codecs. Compatible H.264/AAC MP4 plays directly; unsupported inputs and failed direct browser playback convert to a temporary MP4 before playback starts. Conversion can take time. Stop deletes that playback's output. Browser controls provide pause, seeking, volume, captions and fullscreen. Playback sessions expire after twelve hours; abandoned conversion output is removed at server startup.

## Checks

```sh
npm run lint
npm run format:check
npm test
npm run typecheck
npm run build
npm run test:http
```

The HTTP smoke test uses port 3107, a disposable SQLite directory, and the local `~/Videos` sample. It creates and removes only its own temporary state. The core suite uses generated FFmpeg fixtures and optionally reads the local sample. Neither suite changes media source files.

## Code style

Use Node 25 and the repository's ESLint flat configuration. TypeScript recommended rules, React Hooks checks, promise handling, braces, and separate variable declarations are enforced. Prettier enforces two-space indentation, semicolons, single quotes, trailing commas, and a 100-character print width through ESLint.

```sh
npm run lint        # Check code and formatting; warnings fail the check
npm run lint:fix    # Apply safe automatic lint and formatting fixes
npm run format     # Format source and project configuration
npm run format:check
```

Generated files, runtime data, dependency files, and the requirements documents are excluded from formatting. Fix lint errors before submitting changes; avoid disabling rules to bypass failures.
