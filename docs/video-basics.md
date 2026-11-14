# Understanding video files and FFmpeg

This guide explains containers, codecs, encoding, decoding, and conversion using
Video Vault 3000 and your sample AVI as examples.

## What is inside a movie file?

A movie file usually holds several separate **streams**, also called tracks:

- Video: the moving pictures.
- Audio: sound, possibly in several languages.
- Optional subtitles and metadata, such as the title or chapters.

The **container** packages these streams together and stores timing information
so sound and pictures stay synchronized. AVI, MP4, and MKV are container formats.
The extension, such as `.avi`, normally identifies that packaging.

Think of the container as a shipping box. The video and audio are its contents.
Knowing the type of box does not tell you exactly how its contents are stored.
Two `.mp4` files can therefore require different playback capabilities.
[MDN: media containers](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Containers)

## Encoding, decoding, and codecs

Uncompressed pictures take up a lot of space. For example, a 1920 × 1080 image
using three bytes per pixel is about 6.2 MB. At 30 frames per second, that is about
187 MB every second, before adding sound. This is an illustrative raw RGB
calculation; real video formats can represent pixels differently.

**Encoding** turns pictures or sound into a stored representation, usually using
compression to reduce the amount of data. **Decoding** reconstructs pictures or
sound from that representation so a device can display or play them.

A **codec** is the technology used to encode and decode a stream. Common video
codec names include H.264/AVC, H.265/HEVC, VP9, and AV1. Audio codecs include AAC,
MP3, and Opus. Video and audio use their own codecs independently.

Most movie compression is lossy: it discards some information to reduce size.
Encoding with another lossy codec cannot recover detail already discarded.
[MDN: video codecs](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Video_codecs)

## Container and codec are different things

Here are some example combinations:

| File | Container | Video codec | Audio codec |
| --- | --- | --- | --- |
| Your `Sample.avi` | AVI | MPEG-4 Part 2 (`mpeg4` in ffprobe) | MP3 |
| Video Vault's converted output | MP4 | H.264 | AAC |
| Another possible movie | MKV | H.264 | AAC |

The first row comes from inspecting your actual sample with `ffprobe`. The other
rows illustrate how the same codec can appear in different containers.

The name **MPEG-4** can be confusing: the `mpeg4` codec reported for your AVI is
MPEG-4 Part 2. It is different from H.264, also known as MPEG-4 Part 10 or AVC.
Neither name by itself means that the container is MP4.

Renaming `Sample.avi` to `Sample.mp4` changes only the filename. It changes neither
the container's internal structure nor the codecs.

## Why can VLC play something the browser cannot?

A player needs to understand both the container and the codecs inside it. Browser
support also depends on the browser, operating system, and available media
decoders. A file playing in a desktop application does not guarantee that it will
play in an HTML video element.

For web playback, the server can provide a format combination that the client
supports. H.264 video and AAC audio in MP4 are a common compatibility target, but
no filename extension guarantees playback on every device.
[MDN: HTML video and audio](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content/HTML_video_and_audio)

## What FFmpeg and ffprobe do

**ffprobe** inspects a media file and reports its streams and format. Inspection
does not convert the movie. **FFmpeg** can read containers, decode streams, encode
them with other codecs, and write a new container.

Two different operations are often both called “conversion”:

| Operation | What changes? | Processing and quality |
| --- | --- | --- |
| Remuxing | The container; encoded streams are copied | Usually fast; no re-encoding quality loss |
| Transcoding | One or more streams are decoded and encoded again | More processing; lossy re-encoding can reduce quality |

Remuxing is sufficient only when the destination container accepts the existing
streams and the intended player can decode them. FFmpeg calls copying encoded
streams without decoding or encoding **streamcopy**.
[FFmpeg: streamcopy and transcoding](https://ffmpeg.org/ffmpeg.html#Streamcopy)

FFmpeg is the tool this application uses; converting a video does not inherently
require that particular program.

## What Video Vault 3000 currently does

The playback rules live in [services/playback.ts](../services/playback.ts).
When you press Play, the server inspects the source with `ffprobe` and chooses
between two paths:

1. **Direct playback:** send the original file when its detected format includes
   MP4, its video is H.264 with the `yuv420p` or `yuvj420p` pixel format, and every
   audio stream is AAC. A movie without audio can also pass these checks.
2. **Conversion:** otherwise, run FFmpeg on the server to produce a temporary MP4
   containing H.264 video and AAC audio. A forced compatibility conversion also
   uses this path.

A pixel format describes how pixel information is represented. The formats above
are an additional compatibility check beyond the codec name.

Your AVI follows the conversion path. So does an MKV containing H.264 and AAC:
although remuxing might be enough for that MKV, the app currently transcodes it.
These are the app's fixed rules, rather than a live test of what your particular
browser supports.

The conversion selects the first video stream and, if present, the first audio
stream. It does not preserve every embedded track. The app handles its external
SRT subtitles separately.

The current implementation waits for the **whole conversion to finish** before
marking playback ready. It does not begin playing while conversion continues.
It creates a separate temporary file for each playback session and deletes it
when that session is stopped or cleaned up. Converted movies are not cached for
reuse, so playing the AVI again requires another conversion. Your original file
is never replaced.

## Who does the work?

For your sample, the flow is:

```text
Mini PC / server
  AVI: MPEG-4 Part 2 video + MP3 audio
    → FFmpeg decodes the original streams
    → FFmpeg encodes H.264 video + AAC audio
    → writes a temporary MP4
    → app sends that MP4 over the network

Browser
  receives MP4
    → decodes H.264 video and AAC audio
    → displays pictures and plays sound
```

The browser still decodes during ordinary playback. The extra server work is
transcoding into a compatible representation before that playback can start.

On your mini PC, this means conversion uses CPU time and temporary disk space.
The app currently uses the software `libx264` encoder; it does not configure GPU
or hardware encoding. Its default limit is two simultaneous conversions, with a
combined temporary storage limit of 10 GiB. Actual conversion time depends on the
movie and machine, so a full-length movie can cause a substantial startup wait.

## Inspecting a movie yourself

On a machine with FFmpeg installed, this read-only command reports container and
codec names:

```sh
ffprobe -v error \
  -show_entries format=format_name \
  -show_entries stream=codec_type,codec_name \
  -of json \
  "/path/to/movie.avi"
```

Look at `format_name` for the detected container and at each stream's `codec_name`
for its codec. This is more useful for diagnosing playback than the extension
alone.
