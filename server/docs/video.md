# Lesson video

A lesson can have one video. The owner uploads it from the dashboard, the
server re-encodes it into encrypted HLS, and the owner can play the result
back. Student playback, signed links and the watermark are a later stage;
nothing here depends on them, and `visibility.ts` remains the only thing that
decides what a student can see.

Three ideas carry the whole feature:

1. **The server decides the offset.** A resumable upload where the client
   says where it got to is a resumable upload that corrupts files.
2. **The queue is the database.** One job at a time, claimed with a
   conditional update, kept alive by a heartbeat. Nothing is held in memory
   that a restart would lose.
3. **A key never sits beside the bytes it protects.** One key per video, in
   the database, sealed. On disk for the length of one encode and nowhere
   else, ever.

## What has to be installed

ffmpeg and ffprobe. Both, and they ship together.

```bash
brew install ffmpeg              # macOS
sudo apt-get install ffmpeg      # Debian and Ubuntu
```

Check:

```bash
ffmpeg -version && ffprobe -version
```

If they are somewhere else, point `FFMPEG_PATH` and `FFPROBE_PATH` at them.
A static build dropped in `/opt` is fine; the server never goes through a
shell, so a path with spaces in it is fine too.

**A server without them still starts.** It logs one line and no more:

```
Video: ffmpeg and ffprobe not found. Everything else works; uploading a lesson
video will answer 503 until they are installed. Looked for: ffmpeg, ffprobe.
```

Every other part of the site works. Starting a video upload answers
`503 VIDEO_TOOLS_MISSING`, and the dashboard says so in words the owner can
act on. Refusing to boot would be the wrong trade: a missing encoder should
not take a working course offline.

The processing tests skip when the tools are missing, and say so loudly as a
test of their own rather than as a line of console output the runner
swallows.

## Settings

| Variable | Notes |
| --- | --- |
| `VIDEO_ENC_KEY` | **Required.** 32 bytes, base64: `openssl rand -base64 32`. Seals every video's own key. Deliberately not `JWT_SECRET` or `TOTP_ENC_KEY`: rotating one of those should not make every video unplayable |
| `FFMPEG_PATH` | defaults to `ffmpeg` on `PATH` |
| `FFPROBE_PATH` | defaults to `ffprobe` on `PATH` |
| `MAX_VIDEO_GB` | per video, default `10`, at most `200` |
| `KEEP_VIDEO_ORIGINALS` | `true` keeps the uploaded file after a successful encode. Default `false` |

`KEEP_VIDEO_ORIGINALS=true` roughly doubles the disk a course takes. It is
worth it while the encoder settings are still being tuned, because it means a
re-encode does not mean another upload, and it is not worth it afterwards.

## Uploading

Four routes under `/api/admin/course/lessons/:lessonId/video`, all behind
`requireAdmin` like everything else in the dashboard.

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/` | the lesson's video and any upload in flight |
| POST | `/start` | begins an upload, or reports an existing one |
| POST | `/chunk` | one chunk, raw, at an offset |
| GET | `/status` | how far the upload or the encode has got |
| DELETE | `/` | cancels, in any state |
| DELETE | `/ready` | removes a finished video |

Chunks are 8 MB of `application/octet-stream` with the offset in an
`X-Chunk-Offset` header. The body is raw rather than multipart because
`express.json()` only claims `application/json`, so the bytes reach the
handler unread and are streamed to disk without ever being buffered whole.

### The offset is the server's to give

Every answer carries `receivedBytes`, and that figure is read back off the
file rather than counted up as chunks arrive. A chunk at the wrong offset is
refused with `409 OFFSET_MISMATCH` and the right one:

```json
{ "error": { "code": "OFFSET_MISMATCH", "message": "…", "expectedOffset": 50331648 } }
```

The client moves to that offset and carries on. This is not an error path in
any meaningful sense — it is the ordinary way a lost answer is recovered
from, and it is the reason repeating a chunk is harmless: the second copy is
either refused with the correct offset or written over the identical bytes.

Before every write the file is truncated to the offset. A chunk cut halfway
therefore leaves the file at exactly the last committed offset, with no
partial tail, whether the connection dropped or the process died.

### Two writers cannot both win

A `writing` flag on the row is taken with a conditional `updateMany`:

```ts
where: { id, OR: [{ writing: false }, { writingSince: { lt: stale } }] }
```

One request gets the lock and the other is told `409 CHUNK_IN_FLIGHT`. The
staleness escape matters because the holder of that flag may have been a
process that died, and a lock that only its holder can release is a lock that
wedges the upload for ever.

### One live upload per lesson, for seven days

Starting a second upload for the same lesson while one is in flight answers
`409 UPLOAD_IN_PROGRESS`. Starting it again with *the same file* — same name,
size and modified time — is not a second upload; it is the same one, and the
answer says how far it got. That is what makes reloading the page continue
rather than start again.

Unfinished uploads expire after seven days and are swept at startup.

They are **not** in `tmp/`. That sweep deletes anything over a day old, which
is right for an abandoned lesson attachment and wrong for a video somebody is
coming back to on Monday. They live in `video-partials/` with their own,
longer clock.

### Before the first byte

- the extension is one of mp4, mov, m4v, webm, mkv
- the declared size is within `MAX_VIDEO_GB`
- the disk has room for the original **plus about 2.5× for the output** —
  3.5× the upload in all, which is `OUTPUT_SPACE_FACTOR` in
  `services/video/upload.ts` plus the original itself. Three renditions of a
  well-compressed source commonly come to rather more than the source, and
  the original has to sit there the whole time it is being read.

The disk check is the one worth having. Running out of space halfway through
an hour-long encode wastes the upload, the encode and the owner's afternoon,
and answers with whatever ffmpeg happened to say. Checked up front it is one
sentence before anything is sent:

> There is not enough room on the server for this video. It needs about
> 14 GB free and there is 4 GB. Free some space and try again.

(14 GB being what a 4 GB upload reserves: 3.5 × 4.)

The first bytes are checked against the container's signature as they
arrive, and the whole file goes through ffprobe before anything is queued.

## Processing

### The queue

A `VideoJob` row per video, claimed by a conditional update so two workers
cannot take one job, with a heartbeat every 20 seconds. A job whose heartbeat
is over two minutes old is assumed abandoned and put back as `QUEUED`.

A heartbeat that **cannot be written** — a dropped pool connection, a database
restarted under a long encode — is logged and the job treated as still alive.
It says nothing about the job either way, and aborting a two-hour encode over
one timed-out `UPDATE` would be the worse mistake.

An interrupted encode restarts **from the beginning**, with progress reset to
zero. Half an encode is not a resumption point: the output is a tree of
segments written by a process that no longer exists, in a working directory
that the next startup clears, with a key file that has already been removed.

Three attempts, then `FAILED` with a plain reason — a sentence for the owner,
not a stack trace and not an ffmpeg dump. The card offers Try again. The
ceiling applies to the crash path too: a file that takes the process down with
it is requeued at most three times and then given up on, job and asset both,
rather than claimed again for ever by every restart.

ffmpeg runs at `nice -n 19` **and with one core left free, down to a floor of
two**. Low priority decides who wins a contested core and does nothing about a
process that has taken every core there is: at niceness 20 on an eight-core
machine ffmpeg sat at 544% CPU and the dashboard took over thirty seconds to
answer a navigation. `-threads` is set to one less than the number of cores,
which costs about an eighth of the encoding speed, once per video, and keeps
the course usable while a video is being prepared. This is a single-box
deployment — site, API and Postgres all on the machine doing the encoding —
so that spare core is not spare at all.

**The floor matters more than the subtraction.** The production server has two
vCPUs, where "one less than the number of cores" is one thread — and one
thread is where the hour went. Ten published lessons on the live server took
1.2x to 1.8x their own length to prepare, so an hour of lecture was an hour
and a half of encoding, all of it on half the machine while the other half sat
idle. Below three cores the subtraction stops and both are used; `nice` is
what keeps the site ahead of them, and at two cores that is the right tool,
because there is a core for the scheduler to hand over.

The
worker is a module of its own with no Express in it, so moving it to a
separate process later is a change to how it is started rather than to what
it does.

Deleting the `VideoJob` row is how a job is cancelled. The next heartbeat
finds the row gone, returns false, and the encode is aborted — so cancelling,
and deleting the lesson, both take effect within 20 seconds without anything
having to find a process id.

**A shutdown stops ffmpeg and waits for it.** `SIGTERM` aborts the running
encode, gives the child up to ten seconds to exit, and hands the job straight
back to the queue — at once, and without spending an attempt, because a deploy
is not a failed encode. Without the wait the process exited with a child of its
own still running, holding a working directory and every core it had, and the
next server found that job without a heartbeat and started a *second* ffmpeg on
the same video beside the first.

### What comes out

HLS with AES-128 encrypted segments of about six seconds: 1080p, 720p and
480p, never upscaled. A 640×480 source produces one rendition at 480p, not
three with two of them blurry.

- H.264, `yuv420p`, `-preset medium -crf 20`
- AAC stereo, or no audio track at all when the source has none
- keyframes forced every six seconds in every rendition, so the segment
  boundaries line up and a player can switch quality at any of them
- `-fps_mode cfr`, because a variable frame rate from a screen recorder
  makes segment durations drift away from the playlist's
- rotation applied rather than passed along: HLS segments carry no rotation
  metadata, so a video from a phone held sideways has to be turned here or
  it is sideways for ever
- a poster frame 10% of the way in

**CRF 20 is deliberately generous; the preset is measured.** The material is
slides and screen recordings, where readable text matters more than file size,
and where the usual defaults produce exactly the soft, smeared text that makes
a course look cheap. A course is encoded once and watched for years, so CRF 20
stays.

The preset was `slow` on the same reasoning, and the reasoning does not
survive measurement. On two 20-second 1080p samples of this exact material,
three interleaved rounds each, `medium` costs 11–13% less CPU than `slow` for
0.09 of a VMAF point — indistinguishable by metric and indistinguishable in a
full-size crop of the smallest text on the densest slide. `veryfast` is 30%
cheaper and is where the curve breaks: 1.8 VMAF and 3.6 dB of PSNR, with a
file 9% *smaller* at the same CRF, which is the encoder spending fewer bits
rather than spending them better. `medium` is the floor of what costs nothing
visible; see the table in `transcode.ts`.

**One ffmpeg per rendition, and that was measured too.** Writing all three
renditions from a single invocation is the standard advice, on the grounds
that the original is then decoded once instead of three times. Decoding a
20-second 1080p sample costs 1.5 CPU-seconds against about 50 for the ladder,
so the two saved decodes are 3% — and three encoders running at once give it
back. Three invocations: 49.8 and 47.0 CPU-seconds on the two samples. One
invocation with the same total thread count: 49.1 and 49.7. A wash, for 1.5x
the peak memory, an encode where a failure at 90% loses all three renditions
instead of one, and a command line on which a per-rendition `-maxrate` silently
applies to every rendition.

### The key

One random 16-byte AES-128 key per video.

- in the database on the asset, sealed with `VIDEO_ENC_KEY`
- on disk as a 0600 file in a 0700 directory, for the length of the encode
- removed on success, on failure, and by a sweep at startup with no grace
  period at all — any key file found at boot belongs to an encode that is no
  longer running, so there is nothing to wait for

Everything for one video lives under one random prefix, and the output is
published by renaming the finished tree into place, so a half-written video
is never reachable. Nothing above `video-storage.ts` builds a path; the
Storage interface takes a prefix and a member name, and member names are
checked against a conservative pattern before they ever reach the disk.

A test reads a published segment, checks that MPEG-TS packet alignment is
absent, and runs ffprobe over it to confirm it is not a video. If the
encryption were ever quietly dropped, that test is what would say so.

## Playing it back

Playlist, segments, key and poster all go through `requireAdmin`, each one
checked against the lesson it is asked for. The playlist points at this
server for the key rather than at a file path, so a copied folder of
segments is not playable.

The key's address in the playlist is `../../key` — relative, by exactly two
levels. A rendition playlist is served at `<base>/media/<rendition>/index.m3u8`
and the key at `<base>/key`, so from the playlist the key is two directories
up. Written as the bare word `key`, which is the obvious thing and was the
first version, the player resolved it against the playlist's own directory,
asked for `<base>/media/<rendition>/key`, got a 404, and sat for ever at
`readyState 0` with no error to show for it — every segment fetching with a
200 and nothing ever playing. Relative rather than absolute on purpose: the
published bytes then carry no assumption about where the video is mounted, so
the student routes of the next stage can serve the same files under their own
prefix without rewriting a playlist. There is a test that reads the URI out of
the playlist and resolves it the way a player does.

The key is `Cache-Control: no-store, private`. The segments are
`private, max-age=600` — a shared cache must never hold either.

The client loads `hls.js` only when a player is actually shown. The student
bundle does not grow: `hls.js` is its own chunk, reached only from the
dashboard's.

**hls.js is tried first, and the browser's own player only where hls.js
cannot run.** The obvious order is the other way round — ask the element
whether it plays HLS and reach for the library only if it says no — and it
does not work: Chrome answers
`canPlayType("application/vnd.apple.mpegurl")` with `"maybe"`, which is
truthy, and then cannot play it. `canPlayType` is allowed to guess and for
this type Chrome guesses wrongly, so there is no way to tell Chrome from
Safari by asking it. `Hls.isSupported()` is a test of Media Source
Extensions rather than a guess, so it is what the choice turns on.

In practice that means iOS, where hls.js cannot run at all, gets the native
player — which is the case that matters, because on iOS the native player is
the only one there is. Desktop Safari has Media Source Extensions, so it gets
hls.js, which it plays correctly. That is a small departure from "native HLS
on Safari": the alternative was a browser check by name, and an untested
Safari-only branch is exactly the kind of thing that breaks quietly.

## Replacing and removing

**Replacing keeps the old video playing.** The new one uploads and encodes
while students carry on watching the old one; the swap is one transaction
when the new one is `READY`, and the old bytes go after it commits. If the
new encode fails, the old video is untouched and still playing. Taking a
working video off a live course for the forty minutes a replacement takes
would be the wrong answer every time.

**Removing asks first**, and says what it means: students will no longer see
the lesson. The lesson's own published switch is not touched — a lesson with
no video is hidden by `visibility.ts`, which stays the only rule.

**Cancelling works in every state** and leaves nothing: no rows, no partial
file, no published prefix, no running ffmpeg.

Every one of these is in the audit log: `course.video_upload_started`,
`course.video_ready`, `course.video_failed`, `course.video_replaced`,
`course.video_removed`, `course.video_cancelled`.

## How long the connection is held open

Node's default `requestTimeout` is five minutes for an entire request, which
is wrong for this server in both directions: a 200 MB lesson file on a slow
connection takes longer than that, and the socket is destroyed mid-body
rather than refused politely, so the owner watches an upload die at 80% with
no explanation.

| Clock | Value | Why |
| --- | --- | --- |
| `requestTimeout` | 1 hour | a ceiling on one upload holding a connection |
| `headersTimeout` | 1 minute | headers arrive at once or the caller is not a browser |
| socket idle | 2 minutes | catches a laptop lid closed mid-upload |
| `keepAliveTimeout` | 65 seconds | an idle connection goes before an active one does |

`headersTimeout` must be no larger than `requestTimeout`. Node enforces that
when both are given to `createServer` and does **not** when they are set as
properties afterwards, where getting it the wrong way round stops the request
timeout firing at all, silently. Both figures are asserted against each other
in `tests/server-timeouts.test.ts`.

## How long it takes

Measured on the production server from the segments' modified times, across
ten published lessons: 1.2x to 1.8x the film's own length with one thread at
`slow`, which is roughly **1 hour 35 minutes for a one-hour lesson**, of which
the 1080p rendition is 55%, 720p 29% and 480p 16%.

The two changes together — both cores, and `medium` — were measured head to
head on the same sample, same ladder, three interleaved rounds, wall time for
20 seconds of 1080p:

| | wall |
| --- | --- |
| `slow`, one thread — what is deployed | 25.8s |
| `slow`, two threads | 13.5s |
| `medium`, one thread | 21.4s |
| `medium`, two threads — what this is now | 10.5s |

**2.45x**, of which the second thread is 2.0x and the preset 1.2x. Against the
server's measured 1.55x realtime that puts a one-hour lesson at **about 38
minutes** instead of about 95. The ratio should carry to the server — same
encoder, same settings, same kind of picture — but the figure has not been
run on the production hardware, so it is a prediction. The worker now logs one
line per lesson saying where the time actually went (queued, probe, encode,
poster, publish), so the first real encode answers this rather than another
estimate.

Encrypting does not appear in that list because it is not a stage: AES-128 is
applied by the HLS muxer as each segment is written. Encrypting a whole
published hour separately takes about two seconds.

## Disk

Per hour of video, very roughly:

| | 1080p source | 720p source |
| --- | --- | --- |
| original | 2–5 GB | 1–3 GB |
| 1080p output | ~2.7 GB | — |
| 720p output | ~1.4 GB | ~1.4 GB |
| 480p output | ~0.6 GB | ~0.6 GB |
| **published total** | **~4.7 GB** | **~2 GB** |

So about **5 GB per hour** of 1080p material once the original is deleted,
and about 9 GB while it is being encoded. With `KEEP_VIDEO_ORIGINALS=true`,
8–10 GB per hour and it stays that way.

All of it is on one disk, deliberately. An encode assembles its output in
`STORAGE_DIR/video-work/` — the same filesystem the free-space check measures,
and the same one the finished video is published to, so publishing is a rename
rather than a copy of a few gigabytes of segments. In the system temporary
folder, which is where this used to be, the check was measuring a different
disk from the one being filled: on a server whose `/tmp` is a small partition
or a RAM disk, a 9 GB video could pass the check and then run out of room at
90%. Working directories are cleared at startup, with no grace period — one
exists only while an ffmpeg of this process is writing to it, so if the server
is starting, every directory in there belongs to a run that died.

A twenty-hour course is therefore around 100 GB published. Plan the disk
around the encode, not the result: the peak is higher than the total.

## Backing up

**`STORAGE_DIR` and `VIDEO_ENC_KEY` are one backup, not two.**

The videos are encrypted with keys that are themselves encrypted with
`VIDEO_ENC_KEY`. A restore that brings back the database and the storage
folder but not that one environment value gives you every byte of every
video and no way to decrypt any of it. Nothing will report this: the rows are
intact, the dashboard looks right, the segments are all there, and playback
fails.

Keep the key with the backup, in whatever holds your other secrets, and
check that restoring it is part of the procedure rather than something
somebody remembers.

## Where the code is

| File | What is in it |
| --- | --- |
| `src/modules/admin/routes/video.routes.ts` | the six routes |
| `src/modules/admin/controllers/video.controller.ts` | request and response, including playback |
| `src/modules/admin/schemas/video.schema.ts` | what a start request may say |
| `src/modules/admin/services/video/index.ts` | what the rest of the server may use from the folder below |
| `src/modules/admin/services/video/rules.ts` | the caller's context, and the refusals more than one file gives |
| `src/modules/admin/services/video/state.ts` | the one answer the Video card reads |
| `src/modules/admin/services/video/upload.ts` | starting an upload, and the disk check before it |
| `src/modules/admin/services/video/chunks.ts` | one chunk, the offset, and the write lock |
| `src/modules/admin/services/video/finish.ts` | the last byte: probe it, then queue it |
| `src/modules/admin/services/video/removal.ts` | cancelling, removing, and a deleted lesson's purge |
| `src/modules/admin/services/video/playback.ts` | the prefix and key the playback routes need |
| `src/modules/admin/services/video/cleanup.ts` | uploads nobody came back for |
| `src/modules/video/worker.ts` | the one-job-at-a-time loop |
| `src/modules/video/queue.ts` | claiming, heartbeat, retry, abandonment |
| `src/modules/video/transcode.ts` | the ffmpeg commands and the ladder |
| `src/lib/video/video-tools.ts` | spawning ffmpeg safely, and finding it |
| `src/lib/video/video-probe.ts` | ffprobe, and what it says about a file |
| `src/lib/video/video-storage.ts` | prefixes, partials, working directories, key files, publishing |
| `src/config/timeouts.ts` | the four clocks above |

The course service and controller call into this and hold none of it:
`deleteLesson` purges a lesson's video inside its transaction, and `getCourse`
reads the in-flight status for the list rows. Both reach it through
`services/video/index.ts`, never a file inside the folder.

## Safety notes

ffmpeg is spawned with an argument array and `shell: false`. Never a string,
never a shell, whatever the path contains.

Input is restricted to local files and one named demuxer:

```
-protocol_whitelist file -f mov,mp4,m4a,3gp,3g2,mj2
```

Without that pair, a file named `lecture.mp4` whose contents are an HLS
playlist can make ffmpeg read `/etc/passwd` or fetch a URL on the server's
behalf — a well-known trick and a straightforward way out of the box. Naming
the demuxer means the playlist is never sniffed into in the first place.
There is a test that writes exactly that file and checks it is refused with
`415 NOT_A_VIDEO` and that nothing it points at was read.

Run time and captured stderr are both capped — six hours and 64 KiB, the
tail kept, because the useful part of an ffmpeg error is at the end.
