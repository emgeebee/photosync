# photosync

Photosync collects Synology Photos metadata from the browser, sends it to a local
service, and organizes the source photos into a year/month folder structure.

## Requirements

- Node.js 22 or later
- pnpm
- Synology Photos mounted or accessible from the machine running photosync
- EXIF support available to `exiftool-vendored`

## Install

```sh
pnpm install
```

## Configuration

The service reads these environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3849` | HTTP server port |
| `PHOTOS_ROOT` | `/Volumes/homes/admin/Photos` | Source photo root for user 1 |
| `PHOTOS_ROOT_NADS` | `/Volumes/homes/Nadia/Photos` | Source photo root for user 3 |

The output directory is currently fixed at `/Volumes/photo/favourites/`.

`PHOTOS_ROOT_NADS` is currently implemented as a separate source setting. Mount
both source roots and the output root before starting a sync.

## Start the server

```sh
pnpm start
```

The server listens on `http://localhost:3849` and exposes:

- `POST /api/files` - accepts `{ "files": [...] }` or a top-level metadata array
- `GET /health` - returns service health

For example:

```sh
curl http://localhost:3849/health
```

## Collect files from Synology Photos

1. Open Synology Photos in your browser.
2. Open browser DevTools and select the Console tab.
3. Optionally set `GENERAL_TAG_ID`, `START_TIME`, or `END_TIME` near the top of
   [`browser.js`](browser.js).
4. Paste the contents of `browser.js` into the console and run it.

The script requests metadata in pages, sends the collected records to the local
server, and reports the server response in the console.

## Run from cached metadata

After a server request, metadata is saved to `cache/files.json`. Re-run that
batch locally with:

```sh
pnpm local
```

## Output layout

Photos are written beneath the output directory using their captured timestamps:

```text
/Volumes/photo/favourites/
  2024/
    07/
      2024-07-14 09-30-12.jpg
```

HEIC/HEIF files are converted to JPEG. Existing destination files are skipped.

Synology Photos may include source or backup files with `_original` in their
names. Photosync does not create these files; they may be created by Synology
to retain original media alongside converted or edited variants. When checking
for stale output files, photosync ignores filenames containing `_original`.

## Run summary

At the end of every sync, photosync prints a dated-record summary:

```text
Photos summary: 125 dated record(s)
- 2023: 45 photo(s); busiest month: December (8)
- 2024: 80 photo(s); busiest month: July (14)
```

The summary groups records by the metadata timestamp. The busiest month is the
month with the highest count in that year. A tie is resolved in favor of the
earlier month.
