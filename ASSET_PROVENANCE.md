# Asset Provenance

This record does not change existing licenses or grant general trademark rights.

## Koyomado Icon And Logo

- Scope: `src/assets/koyomado-logo.png`, `src-tauri/icons/app-icon.svg` and the derived PNG/ICO icon variants in `src-tauri/icons`.
- Owner attestation received on 2026-09-29: the owner confirmed that Codex created the green-window/calendar icon and logo for Y-TEC, in response to the question asking whether they may be published and redistributed under the existing project conditions.
- Generation date, exact tool/model, and reference-image inputs: not established. The owner's statement does not prove that no third-party reference images were used.
- Distribution scope confirmed: Koyomado source and official application distributions. This is not permission to use the Y-TEC/Koyomado identity to imply endorsement of unrelated products.
- File identities are recorded in `docs/asset-manifest.json`.

## Documentation Images

- `docs/manual-assets`: explanatory Koyomado screenshots and Google Cloud setup screenshots from the existing canonical source; not user data obtained during this republication.
- All 25 images were visually inspected on 2026-09-29. No actual email address, OAuth client ID/secret, tokens or identifying event details were observed. Examples use generic events; credential fields are hidden.
- Google Cloud screenshots illustrate configuration, not Google endorsement. Google interface/brand elements retain their original rights and are not relicensed under the project's Apache-2.0 license.
- Screenshot labels can differ from the current Google interface. The manuals distinguish the August 2026 captures from the September 2026 policy check.
- Google educational-use guidance: https://about.google/brand-resource-center/guidance/
- Google trademark rules: https://about.google/brand-resource-center/trademark-rules/

## Fonts And Audio

- LINE Seed JP Regular/Bold: SIL Open Font License 1.1; see `src/assets/fonts/OFL.txt`.
- Five included notification sounds: CC0 1.0; see `third_party/opengameart-cc0-notification-sounds/NOTICE.txt` for source pages, retrieval date and known edits.
- The exact source filenames and per-file edits for the three Robin Lamb sounds were not recorded in the canonical notice. They remain unknown; no new edit history is invented.
- No images, fonts or sounds were replaced in this republication candidate.


## Version 1.1.0 Screenshots (2026-10-17)

- The 2026-09-29 notes above describe the earlier republication. New 1.1.0 calendar, storage, ZIP and automatic-backup screenshots were captured from the production Windows executable with a separate synthetic-data fixture.
- Events are examples. The current-storage path was replaced in the screenshot fixture's display with a clearly labeled example, `G:\マイドライブ\Koyomado\data`; it is not this computer's actual path. No backup or storage operation used that display-only example.
- Public images were checked for machine-specific paths, user names, real events and credentials. They contain none. New images use the same existing app UI, font and logo; no new third-party decorative assets were introduced.
- File identities are included in `docs/asset-manifest.json`. The Japanese UI is retained in English listings with English captions.


## Version 1.1.4 Startup Recovery Screenshots (2026-10-29)

- `docs/manual-assets/startup-retry-wait-114.png` and `startup-retry-stopped-114.png` are cropped from the 2026-10-28 tutorial captures of the actual application UI in an isolated browser fixture. File operations were simulated; native file I/O and external network access were disabled. They are explanatory UI captures, not a Windows native integration test.
- The fixture simulates an unavailable drive, then a restored connection. No actual calendar data or OAuth credentials were used. Only the error heading, Reload button and retry status are included; file path fields are excluded.
- Existing Koyomado UI, logo and LINE Seed JP only. No new third-party art or rights changes. Source paths, crop rectangles and hashes are in the local manual-review record; final asset hashes are in `docs/asset-manifest.json`.

## Bilingual Interface Screenshots (2026-12-02)

- The current manual and Store draft use Japanese and English captures from the same development frontend. The calendar, save destinations and OAuth state were populated by an isolated browser fixture using synthetic data, with external requests disabled. Windows dialogs and live Google synchronization were not exercised for these captures.
- Current manual artwork is in `docs/manual-assets/current/` alongside `calendar-en.png`, `calendar-week-en.png` and `language-settings-ja.png`. The current Store draft has five PNGs for each language, including the weekly view.
- Displayed paths and schedules are examples. Captures do not include personal accounts or credentials. Google Cloud console references remain dated August 2026.
- Screenshot hashes and sizes are recorded in `docs/asset-manifest.json`.
