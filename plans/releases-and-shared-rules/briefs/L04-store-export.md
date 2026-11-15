# L04: store notes export

**Trigger:** 876 ships an App Store or Play Store app. D19 (I11). Text: `guidance/later.md` § L04.

## Do

`eight76 release export-notes <unit> [--version] --format fastlane|json --out <dir>` and a download on Release detail
when `distribution` is `store`. Fastlane layout: `fastlane/metadata/<locale>/release_notes.txt` (iOS) and
`fastlane/metadata/android/<locale>/changelogs/<buildNumber>.txt`. Only approved store text; refuse otherwise. 876 never
runs Fastlane.

## Tests

Layout, locales, refusal for unapproved text, build number required for Android.
