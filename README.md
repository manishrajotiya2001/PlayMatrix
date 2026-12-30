# PlayMatrix

[Open the player](https://playnest-watch-7be09.manish881.chatgpt.site/) · [Download and install](https://playnest-watch-7be09.manish881.chatgpt.site/download) · [Test playback](https://playnest-watch-7be09.manish881.chatgpt.site/install#test)

PlayMatrix plays local videos, YouTube links and supported streams. Viewers can open the player as a guest, compare up to four videos in a grid, build playlists and load subtitle files. The portable edition plays local videos offline on a desktop.

## Start with the offline player

Open [portable/PlayMatrix.html](portable/PlayMatrix.html) from a local checkout in your browser. Choose a video or drag several files into the queue. The portable player needs no server or account.

## Build the hosted app

Use Node.js 24, npm and the ZIP command-line utilities. On Linux, run these commands at the root of your checkout.

```bash
npm ci
node scripts/build.mjs
node scripts/validate-artifact.mjs
```

The build writes the Worker module to `dist/server/index.js` and the hosting configuration to `dist/.openai/hosting.json`.

Run the test suites after the build. The download check uses `funzip` from the unzip package.

```bash
for check in checks/*.cjs checks/*.mjs; do
  node "$check" || exit 1
done
```

## Project files

| Folder | Contents |
| --- | --- |
| [client](client) | Web player, downloads page, install flow, gallery and admin interface |
| [server](server) | Request handling, owner access, library, activity and search |
| [drizzle](drizzle) | Database migrations in version order |
| [portable](portable) | Standalone player and quick start guide |
| [scripts](scripts) | Build and validation tools |
| [checks](checks) | Tests for the player, account controls, downloads and backend |

## Hosting and private data

The full app uses a Worker, the `DB` database binding, the `BUCKET` object storage binding and authenticated identity headers from the hosting platform. An alternate host must strip client-supplied identity headers and set them only after authentication. Configure `PLAYNEST_OWNER_EMAIL` and any optional `YOUTUBE_API_KEY` in the host environment. Keep credentials out of Git.

This repository backs up the source code and database schema. Live database records, watch histories, passwords, secret values and videos uploaded to the private library are excluded. The live site is hosted separately.

## Original revision history

All 23 source revisions through v23 were imported in sequence. Each imported commit records its original commit ID and tree ID. GitHub assigned new commit IDs during import. The [original-history branch](https://github.com/manishrajotiya2001/PlayMatrix/tree/original-history) holds a restorable Git bundle with the original IDs and timestamps.

The v23 source tree is `e2040455f70afa7dadddbc09dd860bdb51315b19`. This README was added after the import.
