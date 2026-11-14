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

Open http://127.0.0.1:8099 after starting the container. The port mapping `8099:3000` publishes host port 8099 and forwards it to port 3000 inside the container. Local development still uses port 3000; the Dockerfile and application port do not need changing. After changing the mapping, run `docker compose up -d` to recreate the container with the new port. Update any bookmarks or reverse proxy upstreams to port 8099.

The host home directory is resolved by Compose. A missing source is an error (`create_host_path: false`). Defaults bind to loopback. For LAN access set `LAN_BIND_IP` to the host's private LAN address and restrict port 8099 to your LAN in the host firewall. Do not forward the port or expose it publicly. Use HTTPS through a local reverse proxy if desired. `VIDEO_SOURCE` overrides the host source folder. Keep the named `vault-data` volume when replacing containers.

## Media

Exact layout: `root/category/movies/movie/movie.mp4`, with optional `movie_info.json`, `movie_cover.jpeg`, `movie_subtitle.srt`; category artwork is `category_image.jpeg`. Supported extensions: mkv, mpeg, wmv, flv, m4v, mp4, avi. Writer, cast and genres are arrays of strings. Refer to `docs/spec.md` for validation rules. Unavailable roots fail scans without replacing the catalog; invalid individual movies are skipped and reported.

### Concrete folder example

For **Night of the Living Dead**, the default host folder can look like this:

```text
~/Videos/
└── Horror/
    ├── Horror_image.jpeg
    └── movies/
        └── Night-of-the-living-dead/
            ├── Night-of-the-living-dead.mp4
            ├── Night-of-the-living-dead_info.json
            ├── Night-of-the-living-dead_cover.jpeg
            └── Night-of-the-living-dead_subtitle.srt
```

Only the video is required. Artwork, metadata, and subtitles are optional. Filenames are case-sensitive and must match the category or movie folder exactly. Use `_cover.jpeg` for the movie cover and `_image.jpeg` for category artwork, with a `.jpeg`, `.jpg`, or `.png` extension. When multiple artwork formats exist, `.jpeg` takes priority, followed by `.jpg` and `.png`. Each movie folder must contain exactly one supported video whose basename matches the folder.

### Adding or editing movie metadata

The name `movie_info.json` is a pattern: replace `movie` with the exact movie folder name. For the example above, create or edit `~/Videos/Horror/movies/Night-of-the-living-dead/Night-of-the-living-dead_info.json` on the host with a text editor. The container mounts media read-only; metadata is not edited through the web interface.

Copy [movie_info_example.json](movie_info_example.json) into the movie folder and rename it as shown above. Its contents are:

```json
{
  "title": "Night of the living dead",
  "director": "George A. Romero",
  "writer": ["George A. Romero", "John A. Russo"],
  "year": 1968,
  "genres": ["Horror", "Suspense", "Zombies"],
  "length": 95,
  "plot": "A group of people are trapped in a farmhouse by a horde of zombies. As they struggle to survive, tensions rise and secrets are revealed, leading to a shocking conclusion.",
  "cast": [
    "Duane Jones",
    "Judith O'Dea",
    "Karl Hardman",
    "Marilyn Eastman",
    "Keith Wayne",
    "Kyra Schon",
    "Russell Streiner"
  ]
}
```

All fields are optional. `title`, `director`, and `plot` must be strings; `writer`, `genres`, and `cast` must be arrays of strings. `year` and `length` must be integers, with length expressed in minutes. Use valid JSON: double quotes around keys and strings, no comments, and no trailing commas. An apostrophe inside a double-quoted string, such as `"Judith O'Dea"`, needs no escaping.

Save the file, then sign in as an administrator and use **Admin → Synchronize** for the configured root or category. Repeat synchronization after metadata edits; the application does not watch files automatically. Without a metadata file, the movie uses its folder name as its title. Invalid JSON or invalid supported field types cause that movie to be skipped and reported in the scan results; correct the file and synchronize again.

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
