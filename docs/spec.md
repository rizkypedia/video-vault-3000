# Video Vault 3000 specification

Status: agreed requirements, ready for implementation planning.

Sources: [concept.md](concept.md), [brainstorm.md](brainstorm.md), and the decisions confirmed during their review. Where these sources differ, this specification records the agreed behavior.

## 1. Purpose and scope

Video Vault 3000 is a private, LAN-only web application for browsing and playing a manually maintained movie collection. It runs in Docker, reads media from mounted local or external disks, and restricts access to authenticated users.

The application must not fetch movie information from IMDb, The Movie Database, or similar services. Administrators maintain media, metadata, artwork, and subtitles directly on the filesystem. The web application indexes and presents these files; it does not edit them.

## 2. Source review and confirmed decisions

| Topic | Difference or ambiguity in the source documents | Agreed requirement |
| --- | --- | --- |
| Network access | The brainstorm requires LAN-only access; the concept omits it. | Preserve LAN-only deployment. |
| Movie editing | The brainstorm mentions admin editing without specifying the interface; the concept explicitly excludes a web editor. | Filesystem editing only. |
| Authentication | The concept introduces `admin/admin` and SHA-256 hashing. | Require a chosen admin password during first setup and salted password hashing designed for passwords. |
| Playback formats | The concept lists containers without defining how unsupported browser codecs play. | Convert unsupported video/audio with FFmpeg. |
| Chromecast | The concept includes casting. | Defer to a possible later release. |
| Filenames | The concept alternates between `<movie>.jpeg` and `<movie>_cover.jpeg`, and between `<movie>.json` and `<movie>_info.json`. | Require the exact folder-derived filenames below. |
| Folder layout | One workflow adds an extra `genre` segment absent from the main examples. | Use `root/category/movies/movie/`. |
| Metadata | The concept lists fields but does not define completeness or validation. | Allow missing fields and missing JSON; reject malformed JSON and invalid provided field types. |
| Multiple roots | The concept allows multiple roots without defining duplicate names. | Keep categories separate and label them by root. |
| Synchronization | Deletion, errors, and overlapping scans are unspecified. | Serialize scans, apply updates atomically, remove missing entries after successful scans, and preserve previous data on scan failure. |
| Permissions | The goal mentions selected users without defining per-movie permissions. | Admin-created accounts share the whole library; no per-category or per-movie access rules. |

Additional confirmed decisions:

- Invalid movies are skipped with a report; valid movies can still be indexed.
- Media roots are configured at deployment and mounted read-only.
- The default first root is the host user's `~/Videos`, with additional internal/external HDD or SSD roots still supported.
- Account and catalog data persist across container restarts.
- Admin-created accounts require an initial password change; admins can reset passwords.
- Password changes, resets, deletion, and role changes invalidate existing sessions immediately.
- Usernames and email addresses must be unique; profile edits require the current password.
- The final administrator cannot be deleted or demoted.
- FFmpeg uses temporary output with configurable conversion concurrency and disk limits.
- Playback failures caused by capacity limits or unavailable drives produce retryable errors.
- Stop ends the current playback session and resets playback to the beginning; persistent resume history is excluded.

## 3. Deployment and architecture

- Use Next.js, Material UI, and SQLite in a Docker deployment, with FFmpeg available for media conversion.
- Separate UI components, reusable utilities, API handling, media/service logic, and database access according to the project guidelines. Database queries belong under `DB`, API calls under `api`, external clients under `client`, reusable TypeScript under `util`, and UI components in `.tsx` files under `components`.
- Use Node.js 25 for package installation and project development.
- Persist SQLite account and catalog data outside the container's disposable filesystem. Media roots are separate read-only mounts; conversion output uses separate temporary storage.
- Configure each media root with a stable identifier, display label, and container-visible path. Administrators select only configured roots; the application must not expose an arbitrary filesystem browser.
- Default the first root to the deploying host user's `~/Videos`, mounted read-only at `/media/videos` inside Docker. Resolve the host user's home directory at deployment, rather than using the container user's home directory. Allow the default source path to be overridden at deployment.
- Validate that the default host folder exists and is readable. If it is missing or unreadable, report a configuration error directing the user to create it or configure another root; do not silently mount an empty replacement directory.
- Support additional folders from internal or external HDDs/SSDs alongside the default root. Configure each as a separate read-only mount with its own stable identifier, label, and container path. Each root can be synchronized independently.
- Deployment must restrict service exposure to the private LAN. Internet publishing, public sharing, and remote-access setup are out of scope.
- Session, account, and catalog operations must handle storage errors explicitly. Never report a successful write or scan commit after a failed database operation.

## 4. Media layout and validation

Required structure:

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

All filename stems must match their containing category or movie folder exactly. Artwork supports `.jpeg`, `.jpg`, and `.png`, in that priority order when multiple formats exist. Flexible filename stems and alternate directory layouts are unsupported. Artwork, subtitles, and metadata are optional. Supported video extensions are `mkv`, `mpeg`, `wmv`, `flv`, `m4v`, `mp4`, and `avi`.

The default `~/Videos` root and every additional root must follow this same structure. For example, `~/Videos/adventure/movies/example/example.mkv` maps to `/media/videos/adventure/movies/example/example.mkv` inside the container. Loose video files directly in `~/Videos` are not indexed as movies. Initial indexing requires an administrator to click **Synchronize**, just like subsequent updates.

A valid movie folder must contain exactly one supported video, named `<movie>.<extension>`. Missing videos, multiple supported videos, and incorrectly named supported videos invalidate that movie. Unrelated files must not be interpreted as additional movies.

Missing or unreadable artwork displays a placeholder. Missing subtitles disable subtitle controls. Invalid subtitle content must report a subtitle error without preventing playback of an otherwise valid movie.

### Metadata

`<movie>_info.json` must be a JSON object. All supported fields are optional:

| Field | Type | Meaning |
| --- | --- | --- |
| `title` | string | Display title; absent or empty title falls back to the folder name. |
| `writer` | string array | Writer names. |
| `director` | string | Director information. |
| `year` | integer | Release year. |
| `genres` | string array | Genres. |
| `length` | integer | Duration in minutes. |
| `plot` | string | Plot description. |
| `cast` | string array | Cast names. |

Example:

```json
{
  "title": "Example Movie",
  "writer": ["Writer One", "Writer Two"],
  "director": "Example Director",
  "year": 2020,
  "genres": ["Adventure"],
  "length": 120
}
```

A missing JSON file is valid: use the folder name as the title and leave other metadata blank. A malformed JSON document, a non-object document, or an incorrectly typed supported field invalidates the movie. Unknown metadata fields have no application behavior. Render metadata as text, never executable markup.

Movie identity is the configured root identifier plus the relative movie-folder path. Category identity is the root identifier plus the relative category path. Identically named categories in separate roots remain separate, and their root labels must be visible.

## 5. Synchronization

Only administrators may synchronize. Support a selected configured root or a selected category within that root. Synchronization never modifies media source files.

1. Validate the selected root and scan scope and verify that the root is available and readable.
2. Allow only one active scan application-wide. Reject overlapping requests with a clear busy response.
3. Build and validate a candidate catalog for the selected scope without exposing partial results.
4. Skip invalid individual movies and collect actionable errors identifying their root, relative path, and reason.
5. On successful traversal, commit the candidate catalog atomically, replacing only the selected scope. New and updated valid entries become visible immediately; entries missing from the successfully scanned scope are removed.
6. On root unavailability, directory traversal failure, interruption, or database commit failure, discard the candidate and preserve the previous catalog.

A successful scan with skipped invalid movies may commit valid results. Invalid movies are excluded from the replacement catalog, including previously indexed movies that are now invalid; report these exclusions. This differs from a failed traversal, which must preserve the entire previous scope.

A missing or unreadable root must never be treated as an empty successful scan. A readable root with no categories can be a valid empty library. Category-level scans must not delete entries from other categories or roots.

The scan result must show success or failure, counts of added/updated/removed/skipped entries, and individual errors. Restarting after an interrupted scan must leave the previous committed catalog usable and permit a new scan. Database transactions provide rollback of uncommitted catalog changes; source-file rollback is unnecessary because sources are read-only.

Changes to files become catalog changes through explicit synchronization. If a file disappears before synchronization, browsing may retain its entry, but playback must show a clear source-unavailable error.

## 6. Accounts, sessions, and authorization

### Roles

| Capability | Administrator | View-only user |
| --- | --- | --- |
| Browse all categories and movies | Yes | Yes |
| Play movies and available subtitles | Yes | Yes |
| Edit own profile | Yes | Yes |
| Synchronize configured roots/categories | Yes | No |
| List, create, delete, reset passwords, or change roles of accounts | Yes | No |
| Edit media or metadata through the web UI | No | No |

Enforce permissions on server-side operations, including media, artwork, subtitle, and converted-stream access. Hiding controls alone is insufficient. Unauthenticated requests must not expose the library or media files. Paths supplied by clients must not permit access outside configured roots, including through path traversal or symlinks escaping a root.

### Setup and account lifecycle

- First setup requires choosing initial administrator credentials; there must be no default `admin/admin` account. Setup creates the initial admin once and becomes unavailable after successful initialization. Concurrent setup submissions must not create multiple initial administrators.
- Store passwords with a salted algorithm designed for password hashing; plain SHA-256 is not acceptable. Never persist plaintext passwords.
- Administrators create accounts with a username, unique email, role, and initial password. There is no public signup.
- Initial and reset passwords require a password change before normal library access. An administrator resets passwords through the authenticated admin interface; email recovery is out of scope.
- Profiles expose username, email, and password editing. All profile edits require the current password. Reject duplicate usernames/emails and invalid inputs without partially updating the account.
- Password changes, password resets, account deletion, and role changes immediately invalidate affected existing sessions. A password-changing user must authenticate again after the change.
- Validate the last-admin constraint transactionally so concurrent deletion or demotion requests cannot leave the system without an administrator.
- Logout invalidates the current session. Expired or invalid sessions return the user to login; active playback must also respect session invalidation.

## 7. Pages and visual behavior

Use a mobile-first responsive layout with header, content, and footer. Header and footer use `#032541`; content is white. The header displays **Video Vault 3000**. The footer displays copyright information.

Navigation is contextual: signed-out users see Login; signed-in users see Profile and Logout; administrators additionally see Admin. This resolves the concept's conflict between listing these destinations and saying to display only Logout after login.

| Page | Required behavior |
| --- | --- |
| Login | Username and password form; first destination for users without a valid session. Show clear authentication errors. |
| Main | Responsive category grid, category names, root labels, and category artwork/placeholders. Artwork target size: 305 × 171. |
| Movies | Movies in the selected category with titles and cover thumbnails/placeholders. Cover target size: 182 × 273. |
| Single movie | Cover on the left and title/play action on the right where space permits; stack on narrow screens. Cover target size: 432 × 648. Show available plot, genres, director, writer, year, cast, and length. |
| Playback | Authenticated player with play/pause, stop, adjustable display size/fullscreen, and available subtitle selection/toggle. |
| Profile | View/edit own username, email, and password subject to the account rules. |
| Admin | Manage accounts and synchronize configured roots/categories; show scan status and errors. |

Preserve artwork aspect ratios while adapting to the viewport. The cover play shortcut must work with mouse hover, keyboard focus, and touch; users must also have a visible play action independent of hover. Empty categories and empty libraries must have explicit empty states.

## 8. Playback and conversion

- Support the listed input containers through direct playback when compatible or FFmpeg conversion when video/audio is unsupported by the browser. A filename extension alone must not determine browser compatibility.
- Convert without changing original files. Use temporary output and clean it up when sessions stop, fail, or expire; reclaim abandoned output after restart.
- Enforce configurable limits on active conversions and temporary disk consumption. Parallel playback sessions must have isolated conversion lifecycle management so stopping one session does not terminate another.
- When conversion capacity or temporary storage is exhausted, refuse the affected playback request with a clear retryable error; do not destabilize existing sessions.
- Report corrupt/unreadable media, conversion failure, and source disappearance explicitly. Source recovery or capacity becoming available must allow a fresh playback attempt.
- Enable subtitles only when the matching SRT file exists and can be read. Convert subtitle representation as needed for browser playback.
- Pause retains the current position in the active session. Stop terminates that session and resets position to the beginning. Persistent playback position and history are out of scope.
- Chromecast is not required for this release.

## 9. Acceptance criteria

Implementation must include tests for new functionality, with relevant tests run before completion. At minimum, verify:

1. An unauthenticated user cannot browse the catalog or request media, artwork, subtitles, or converted output.
2. Initial setup requires a chosen password, cannot be repeated, and remains safe under concurrent submissions.
3. View-only users can browse/play the shared library and edit their own profile, but cannot invoke admin operations directly.
4. Password-change requirements, current-password checks, uniqueness constraints, and immediate session invalidation work without partial writes.
5. Concurrent admin deletion/demotion cannot remove the final administrator.
6. Exact media filenames and layout are enforced; missing metadata uses defaults; malformed metadata, wrong field types, missing videos, and multiple videos are reported and skipped.
7. Missing covers display placeholders, missing subtitles disable controls, and subtitle errors do not block video playback.
8. Equal category names on two roots appear separately with root labels and distinct movie identities.
9. A successful scan adds/updates valid entries and removes missing entries only within its scope; invalid previously indexed movies are excluded and reported.
10. Unavailable drives, traversal errors, interrupted scans, and failed commits preserve the previous catalog. Overlapping scans cannot both run.
11. Direct playback and FFmpeg fallback work for representative supported inputs; conversion errors, exhausted limits, and disconnected drives produce actionable retryable errors.
12. Parallel playback sessions are isolated, Stop resets playback, and temporary output is reclaimed after completion/failure/restart.
13. Traversal and symlink escapes cannot expose files outside configured roots; media synchronization never writes to source mounts.
14. Account/catalog data survive container restart and container replacement when persistent storage is retained.
15. Mobile, keyboard, mouse, and touch users can navigate categories, open movies, start playback, and access profile actions.
16. Default deployment resolves the host user's `~/Videos` and mounts it read-only at `/media/videos`; missing/unreadable folders produce a configuration error rather than a silent empty replacement. The source path can be overridden.
17. The default root and additional internal/external disk roots coexist with separate identities and labels, follow the same category/movie structure, and support independent manual synchronization. Loose videos in a root are not indexed as movies, and setup does not automatically trigger a scan.

## 10. Exclusions

- Internet-facing hosting and public sharing.
- Public registration, email password recovery, and per-user/per-category media permissions.
- Web-based media uploads, filesystem management, metadata editing, artwork editing, and subtitle editing.
- External movie metadata APIs.
- Automatic background synchronization.
- Chromecast and persistent playback history/resume.

The requirements above settle the reviewed product decisions. Implementation choices such as the password-hashing library, session mechanism, FFmpeg command details, and configurable limit values must be selected during technical design while preserving these behaviors.
