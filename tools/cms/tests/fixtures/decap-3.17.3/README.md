# Files saved by Decap CMS 3.17.3

Output of a real Decap CMS 3.17.3 editor (self-hosted bundle, generated `config.yml`,
`local_backend` with `decap-server` 3.11.6), saved on 2026-11-12 from a copy of a pilot client.
`before/` holds the same files as they were before the edit. The business details (names,
addresses, phone numbers, ids, links) were later replaced by neutral stand-ins in both folders
alike, so each pair still differs only by the edit; the layout and YAML style Decap wrote are
unchanged. Do not reformat (listed in `.prettierignore`).

| File | Edit made in the editor |
| --- | --- |
| `site/company.json` | `brandName` → "Pohřební služba Vzor TEST" |
| `site/contact.json` | second phone `number` → "+420000000199" |
| `site/pricing.json` | first price `amount` 18900 → 19500 (status left "demo") |
| `guidance/umrti-doma.md` | " Upraveno." appended to `summary` (body untouched) |
| `pages/o-nas.md` | " Testovací věta." appended to the first body paragraph; hero image replaced with `kvetiny-na-rakev-bila.jpg` (the admin page cleared the inherited rights confirmation on save), then rights confirmed again and saved |

`tools/cms/tests/decap-roundtrip.test.ts` checks that each saved file, read by core, equals its
`before/` copy with only these edits.
