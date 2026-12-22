# SignPath Foundation application: Soluna

Status: draft for review. Nothing has been submitted.

Form read live at https://signpath.org/apply on 2026-12-22. Terms, which are also the Code of Conduct the form asks you to accept, read at https://signpath.org/terms.html the same day.

## What the form asks, and the answer for each

- Project Name: needs a name a Google search clearly identifies. See open question 1.
- Repository URL: https://github.com/Romany-Osama/Soluna
- Homepage URL: https://github.com/Romany-Osama/Soluna
- Download URL: must be a page that mentions the project uses the SignPath Foundation for code signing. See open question 2.
- Privacy Policy URL: https://github.com/Romany-Osama/Soluna#privacy-policy once the README section is on main.
- Wikipedia URL: leave empty. There is no article.
- Tagline: A calm, lightweight Windows music player for YouTube Music and Spotify.
- Category: chosen from the form's dropdown. Music or audio.
- Description: below.
- Reputation: below. This is the weakest field.
- Maintainer Type: individual, not an organization.
- Build System: GitHub Actions.
- First Name / Last Name: Romany Osama.
- Email: romanyosama159@gmail.com. The field asks for a business email only when the project is sponsored or backed by a company; Soluna is neither.
- Company Name: leave empty.
- Primary Discovery Channel, and the optional exact source: how the project's maintainer actually found SignPath. See open question 3.
- Consent boxes: agree to the Code of Conduct, and agree to SignPath storing and processing the data. The marketing box is optional.

## Description

Soluna is a free and open-source desktop music player for Windows 10 and Windows 11, built with Tauri (Rust backend, React and TypeScript frontend). It brings a user's own YouTube Music account, and optionally their Spotify library and playlists, into one native application with time-synced lyrics and offline listening for songs they own. It has no advertising, no analytics, no telemetry and no project-owned server, and the complete source, build scripts and CI configuration are public in the repository above. It is released as a Windows installer and a portable build, both produced by GitHub Actions from tagged commits.

## Reputation

Public download counts on the release page total 591 across 15 releases since the first release in August 2026, with the most-downloaded release at 291. The repository is public, with an issue tracker and a changelog covering every release. There is no press coverage, no community forum and no third-party discussion to point to.

## How the project relates to Meld

Soluna is an independent Windows implementation, in Rust and TypeScript, that follows the behaviour and design of Meld, which is an Android and Compose Multiplatform application written in Kotlin. The source code in this repository is original to Soluna and contains no files from the upstream project; the repository has a single-root history authored entirely by Romany Osama, and no file in it is identical to any file in the upstream repository. Meld is credited in NOTICE as the design and behavioural reference, the project is licensed GPL-3.0-only in line with upstream, and the README states that Soluna is not an official Meld release and is not affiliated with or endorsed by YouTube, Google or Spotify.

## Open questions only the maintainer can settle

1. Project Name. "Soluna" alone is a common word, so a Google search does not clearly identify this project, and the field requires that it does. Options: submit as "Soluna Music", "Soluna Desktop", or keep "Soluna" and accept the risk.
2. Download URL. The field requires the download page to mention SignPath Foundation code signing. The README will once the policy section is merged, but the releases page does not. Either point the field at the repository page, or add the sentence to the release notes of a future release.
3. Discovery channel. How the maintainer found SignPath Foundation.

## Notes, not part of the application

- SignPath accepts at its discretion and there is no appeal. Reputation is the field most likely to sink this: 591 downloads, 2 stars, 1 watcher.
- Upstream Meld also publishes a Windows build (v1.0.3). Its installer carries no Authenticode signature as of 2026-12-22, and Meld does not appear among SignPath Foundation's published projects, so it is not a precedent either way. Upstream is a Kotlin application and Soluna is not, which is what a reviewer comparing the two will see.
- Soluna was branded "Meld Desktop" before 0.4.0, and its data folder was "Meld Desktop". Upstream's Windows installer is also called Meld Desktop. Expect a reviewer to notice the shared name; the README disclaimer is what answers it.
- The fallback if this is refused is the Certum Open Source cloud certificate at EUR 49 per year in the maintainer's own name.
- Multi-factor authentication must actually be on for the GitHub account, and used on SignPath. The terms require it and the policy's roles block asserts it.
