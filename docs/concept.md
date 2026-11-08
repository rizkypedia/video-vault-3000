# Video Vault 3000 concept

This concept reflects the agreed requirements in [spec.md](spec.md). The specification defines detailed behavior and acceptance criteria.

## Goal

Video Vault 3000 is a private, LAN-only web application for browsing and playing a manually maintained movie collection. It runs in Docker and reads videos from mounted local HDDs or external HDDs/SSDs.

Only authenticated, administrator-created users can access the collection. All signed-in users share the whole library, without per-user or per-category access restrictions.

Administrators maintain videos, metadata, artwork, and subtitles directly on the filesystem. The application indexes and displays these files without fetching movie information from IMDb, The Movie Database, or similar services.

## Web UI

Use a mobile-first responsive flex or grid layout with a header, content area, and footer. Header and footer use `#032541` (RGB 3, 37, 65); content is white. Preserve artwork aspect ratios while adapting to the viewport.

The header displays **Video Vault 3000** and contextual navigation:

- Signed-out users: Login.
- Signed-in users: Profile and Logout.
- Administrators: Profile, Admin, and Logout.

The footer displays copyright information. Show explicit empty states for empty libraries and categories.

### Login page

Users without a valid session first see a username/password form with clear authentication errors. Initial and reset passwords must be changed before normal library access.

### Main page

After login, show categories in a responsive grid with names, visible root labels, and artwork/placeholders. The artwork target size is 305 × 171. Identically named categories in different roots remain separate.

### Movies page

Selecting a category opens its movies, each with a title and cover thumbnail/placeholder. The cover target size is 182 × 273.

### Single movie page

Display the cover on the left and title/Play button on the right where space permits; stack on narrow screens. The cover target size is 432 × 648. Show available plot, genres, director, writer, year, cast, and length in minutes.

Offer a cover play shortcut through mouse hover, keyboard focus, and touch. A visible Play button must remain available independently of hover.

### Playback page

Support play/pause, Stop, adjustable display size/fullscreen, and toggling available subtitles. Pause retains the current position within the active session. Stop ends the session and resets playback to the beginning. Persistent playback history/resume is out of scope. Chromecast is deferred to a possible later release.

Supported input extensions are `mkv`, `mpeg`, `wmv`, `flv`, `m4v`, and `mp4`. Play compatible media directly and convert unsupported video/audio with FFmpeg. Extension alone does not establish browser compatibility.

Conversion never modifies source files. Use temporary output with configurable conversion concurrency and disk limits. Clean up output when sessions stop, fail, or expire, and reclaim abandoned output after restart. Parallel sessions must be isolated so stopping one does not terminate another.

Report corrupt/unreadable media, conversion errors, unavailable drives, and exhausted capacity clearly. Capacity and drive failures must allow a fresh playback attempt once resolved.

Enable subtitles only when the matching SRT file exists and is readable, converting its representation for the browser as needed. Invalid subtitles produce a subtitle error without blocking otherwise valid video playback.

### Profile page

Users can view/edit their username, email, and password. Every profile edit requires the current password. Usernames and email addresses must be unique; invalid updates must not partially change the account.

### Admin page

Administrators manage users and synchronize configured roots/categories. Show scan status, result counts, and actionable errors. Media and metadata editing remain filesystem operations.

## Media storage

Configure each root at deployment with a stable identifier, display label, and container-visible path. Mount roots read-only inside the container. Administrators select configured roots rather than browse arbitrary filesystem paths.

The default first root is the deploying host user's `~/Videos`, mounted read-only at `/media/videos` inside Docker. Resolve the host home directory during deployment; this is not the container user's home directory. The default path can be overridden during deployment.

`~/Videos` follows the same category/movie structure below; loose videos directly in that folder are not indexed as movies. If the host folder is missing or unreadable, report a configuration error so the user can create it or choose another root. Do not silently mount an empty replacement folder.

### Folder structure and filenames

```text
<root>/
  <category>/
    <category>_image.jpeg
    movies/
      <movie>/
        <movie>.<extension>
        <movie>_cover.jpeg
        <movie>_subtitle.srt
        <movie>_info.json
```

For example, a movie video can be stored at `collection/adventure/movies/raiders-of-the-lost-ark/raiders-of-the-lost-ark.mkv`, with artwork named `raiders-of-the-lost-ark_cover.jpeg` in the same movie folder.

Names must match their containing category/movie folder exactly. Flexible filenames, alternate artwork extensions, and alternate directory layouts are unsupported.

Each movie folder must contain exactly one supported video named `<movie>.<extension>`. Missing videos, multiple supported videos, or incorrectly named supported videos invalidate that movie. Unrelated files must not be interpreted as additional movies.

Artwork, subtitles, and metadata are optional. Missing or unreadable artwork uses placeholders; missing subtitles disable subtitle controls.

### Movie metadata

`<movie>_info.json` must be a JSON object. All fields are optional:

| Field | Type |
| --- | --- |
| `title` | string |
| `writer` | string array |
| `director` | string |
| `year` | integer |
| `genres` | string array |
| `length` | integer, in minutes |
| `plot` | string |
| `cast` | string array |

Example:

```json
{
  "title": "Example Movie",
  "writer": ["Writer One", "Writer Two"],
  "year": 2020,
  "genres": ["Adventure"],
  "length": 120
}
```

Missing JSON is valid: use the folder name as the title and leave other fields blank. An absent or empty title also falls back to the folder name. Malformed JSON, a non-object document, or an invalid type in a supported field causes the movie to be skipped and reported. Unknown fields have no application behavior. Display metadata as text rather than executable markup.

### Multiple roots

Support multiple configured roots. Keep same-named categories in different roots separate and show root labels. Identify each movie/category using its root identifier and relative folder path.

The default `~/Videos` root does not limit additional roots. Folders on internal or external HDDs/SSDs can be configured as separate read-only mounts with their own stable identifiers, labels, and container paths. Each follows the same folder structure and can be synchronized separately.

## Adding, changing, and synchronizing movies

1. Create the required category/movie structure under the host user's `~/Videos`, or another chosen root.
2. Use the default read-only mount from `~/Videos` to `/media/videos`, override it, or configure additional read-only roots during deployment.
3. Add videos and optional metadata, artwork, and subtitles using the exact filenames above.
4. Sign in as an administrator, select the configured root or category, and click **Synchronize**.

Repeat filesystem edits and manual synchronization whenever files are added, changed, or removed. The application does not automatically watch folders or scan in the background.

Allow only one scan at a time application-wide; reject overlapping requests with a clear busy response. Build a candidate catalog and apply it atomically after successful traversal, without exposing partial results.

Skip invalid individual movies and report their root, relative path, and reason. A successful scan adds/updates valid entries and removes missing entries within its scope. Previously indexed movies that are now invalid are also excluded and reported. Category scans must not alter other categories or roots.

If a root is unavailable, traversal fails, a scan is interrupted, or the database commit fails, discard the candidate and preserve the previous catalog. Never interpret an unavailable drive as an empty successful scan. A readable root with no categories can be a valid empty library.

Results show success/failure, counts of added/updated/removed/skipped entries, and individual errors. After restart, the previous committed catalog remains usable and another scan can run. Transactions roll back uncommitted catalog updates; source-file rollback is unnecessary because synchronization never writes to sources.

Before synchronization, a deleted file may still appear in the catalog. Playback must then show a source-unavailable error.

## User management and security

There are two roles: **Administrator** and **View-only user**.

- Both roles can browse/play the whole collection and edit their own profile.
- Administrators can synchronize roots/categories and list, create, delete, reset passwords, and change roles of accounts.
- Neither role edits media or metadata through the web application.

First setup requires choosing initial administrator credentials. There is no default `admin/admin` account. Setup becomes unavailable after initialization, and concurrent submissions must not create multiple initial administrators.

Store passwords with a salted algorithm designed for password hashing, never plaintext or plain SHA-256. Administrators create accounts with a username, unique email, role, and initial password. Initial/reset passwords require a change before normal library access. There is no public signup or email recovery.

Password changes, resets, account deletion, and role changes immediately invalidate affected sessions. After changing a password, the user signs in again. Logout invalidates the current session. Expired/invalid sessions return users to login; playback must respect session invalidation.

The last administrator cannot be deleted or demoted, including through concurrent requests. Account writes must be atomic and storage failures reported explicitly.

Enforce permissions server-side for catalog operations, media, artwork, subtitles, and converted streams. Prevent path traversal and symlinks from exposing files outside configured roots. Restrict service exposure to the private LAN.

## Technology and persistence

The Docker deployment includes Next.js, Material UI, SQLite for accounts/catalog data, and FFmpeg. Use Node.js 25 for package installation and development.

Persist account/catalog data outside the disposable container filesystem so they survive restarts and container replacement. Separate read-only media mounts from temporary conversion storage. Never report successful account/catalog writes after storage failures.

Follow project separation rules: UI in `.tsx` files under `components`, reusable TypeScript under `util`, API calls under `api`, external clients under `client`, and database access under `DB`. Test new functionality against the acceptance criteria in [spec.md](spec.md).

## Out of scope

- Internet-facing hosting, public sharing, and remote-access setup.
- Public signup, email password recovery, and per-user/per-category media permissions.
- Web-based uploads, filesystem management, and metadata/artwork/subtitle editing.
- External movie metadata APIs.
- Automatic folder watching/background synchronization; administrators synchronize manually.
- Chromecast, deferred as a possible later enhancement.
- Persistent playback history/resume positions.
