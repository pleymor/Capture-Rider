# Microsoft Store listing as code

Every release (Bump & Release, Publish to Microsoft Store) sends this folder to the Store
with the package, through the Microsoft Store submission API
(`scripts/store/store-submit.js`). Edit the listing here, not in Partner Center.

```
store/listing/
  store.json                 media slots, fallback language, submission name prefix,
                             "Developed by" (developedBy, same in every language, 255 characters)
  certification-notes.txt    "Notes for certification", sent with every submission
  <lang>/listing.json        texts of one Store language (20: src/i18n/languages.json "store")
  <lang>/media/...           that language's own media (optional, see Fallback)
```

## listing.json

| Key | Store field | Limit (checked offline) |
|---|---|---|
| `title` | Product name | must be the reserved name, `Capture Rider`. Only sent for a language outside the MSIX: the 20 package languages take the name from the manifest (setting it as well makes the submission fail after commit) |
| `shortDescription` | Short description | 1000 characters (advised under 270) |
| `description` | Description | array of lines joined with a line break; 10000 characters |
| `features` | Product features | 20 items, 120 characters each (the Partner Center form) |
| `keywords` | Search terms | 7 terms, 30 characters each, 21 words in all |
| `screenshotCaptions` | Screenshot captions | one per screenshot, in the order of `store.json`; 200 characters |
| `trailerTitle` | Trailer title | 255 characters |

"What's new" (1500 characters) is not in these files: it comes from the release notes of the
tag being published (GitHub release body). The Markdown is turned into plain text (bullets
`•`, no `by @user in <PR>`, no conventional-commit prefix, no "Full Changelog"). A language
can have its own text with a block in the release notes:

```markdown
<!-- store-whats-new:fr-fr -->
* Interface en 20 langues, avec un réglage Langue
<!-- /store-whats-new -->
```

Without release notes, the current "What's new" of each language is kept.

## Media and fallback

`store.json` lists the media slots (paths relative to `<lang>/media/`): 7 screenshots
(`Screenshot`, 1366x768 to 3840x2160 PNG), the 1:1 box art (`StoreLogoSquare`, 1080 or 2160),
the 2:3 poster art (`StoreLogo9x16`, 720x1080 or 1440x2160), the 1:1 app tile icon (`Icon`,
300x300), the 16:9 super hero art (`PromotionalArt16x9`, 1920x1080 or 3840x2160) and a trailer
(`trailer/trailer.mp4`, 1920x1080, with `trailer/thumbnail.png`, 1920x1080).

**Fallback**: for each slot, a language uses its own file when `<lang>/media/<path>` exists,
otherwise the `en-us` one. The upload zip holds each file once, shared by every language that
falls back to it (the way Microsoft's StoreBroker does it). Today:

- `en-us`: every slot, English interface (marketing kit, `marketing/store-submission/en/`).
- `fr-fr`: its own screenshots and trailer (French interface, `marketing/store-submission/fr/`);
  logos and hero art from `en-us`.
- the 18 other languages: English media by fallback; texts translated from the English
  listing, **to be proofread by native speakers**.

The `en-us` and `fr-fr` texts follow the marketing kit (`store-listing.txt`, `fiche-store.txt`),
except that English writes the key as `PrtScn`, the label the app shows (`key.prtscr`).
A `<lang>/media/PLACEHOLDER.md` file marks placeholder media: the dry run warns while it exists.

## Check offline

```bash
node scripts/store/store-submit.js --dry-run [--msix file.msix] [--release-notes notes.md] [--out dir]
npm test   # tests/store-listing.test.js, tests/store-submit.test.js
```

The dry run prints the submission summary, the zip content and "What's new", checks every
limit and image size, and with `--out` writes `payload.json`, `summary.json` and `upload.zip`.

## What a release does in the Store

1. reads the app; a pending submission is handled first:
   - a draft or failed submission created by this pipeline (its certification notes end with
     the `[capture-rider-ci]` line) is deleted;
   - any other draft stops the run with a message; rerun Publish to Microsoft Store with
     `replace_pending` to let it delete that draft;
   - a submission in progress (commit, pre-processing, certification, publishing) stops the
     run: the Store allows one pending submission and that one cannot be replaced. Rerun
     Publish to Microsoft Store with the tag once it is published.
2. creates a submission (a copy of the last published one), replaces the package, the texts,
   screenshots, logos, hero art and trailers of the 20 languages, and the certification notes.
   Other fields (properties, pricing, age ratings, Xbox images, listings in other languages)
   stay as they are;
3. updates the submission, uploads the zip, commits, and polls until it reaches certification
   (30 minutes at most: past the commit the Store carries on by itself; a commit still
   pending at that point fails the step). A `CommitFailed` prints the Store's
   errors, and for the opaque `InvalidState` the known causes.

The listing languages are lower case (`en-us`): the API rejects `en-US`.
