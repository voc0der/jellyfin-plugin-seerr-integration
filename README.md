<p align="center">
  <img src="icon.png" alt="jellyfin-plugin-seerr-integration icon" width="180" />
</p>

# jellyfin-plugin-seerr-integration

<p align="center">
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration">
    <img src="https://img.shields.io/badge/since-11%2F19%2F2026-2563EB?style=flat-square&logo=github&logoColor=white" alt="Since" />
  </a>
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration/releases/latest">
    <img src="https://img.shields.io/github/v/release/voc0der/jellyfin-plugin-seerr-integration?label=&style=flat-square&logo=github" alt="Release" />
  </a>
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration/blob/main/manifest.json">
    <img src="https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2Fvoc0der%2Fjellyfin-plugin-seerr-integration%2Fmain%2Fmanifest.json&search=%22targetAbi%22%3A%5Cs*%22(%5Cd%2B%5C.%5Cd%2B)&replace=%241%2B&label=jellyfin&color=AA5CC3&style=flat-square&logo=jellyfin" alt="Jellyfin Version" />
  </a>
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration/tree/main/tests">
    <img src="https://img.shields.io/badge/coverage-100%25-brightgreen?style=flat-square&logo=dotnet" alt="Coverage" />
  </a>
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration/actions/workflows/codeql.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/voc0der/jellyfin-plugin-seerr-integration/codeql.yml?branch=main&label=codeql&style=flat-square&logo=githubactions" alt="CodeQL" />
  </a>
  <a href="https://github.com/voc0der/jellyfin-plugin-seerr-integration/issues">
    <img src="https://img.shields.io/github/issues/voc0der/jellyfin-plugin-seerr-integration?color=DAA520&style=flat-square&logo=github" alt="Issues" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/github/license/voc0der/jellyfin-plugin-seerr-integration?label=&color=97CA00&style=flat-square&logo=opensourceinitiative" alt="License" />
  </a>
</p>

A Jellyfin plugin that adds a **Requests** page to Jellyfin Web. Users browse trending and popular movies and series from Seerr, search, open details, and request titles or single seasons without leaving Jellyfin and without a second login. Every request is made as the signed-in Jellyfin user through [Seerr Proxy](https://github.com/voc0der/jellyfin-plugin-seerr-proxy), so Alice's requests belong to Alice and Bob's to Bob.

<p align="center">
  <img src="docs/images/requests-discover.jpg" alt="The Requests page in Jellyfin Web, showing trending and popular titles" width="880" />
</p>
<p align="center">
  <img src="docs/images/requests-series.jpg" alt="A series on the Requests page, with seasons and their request status" width="880" />
</p>

## Features

- Requests entry in the navigation: the side menu in the Desktop, Mobile and TV display modes, and the app bar and phone menu in the default display mode
- An optional menu hint: a small arrow and a line of your own text by the menu button, pointing each user to Requests until they open it or close the hint
- Trending, popular and upcoming movies and series, with poster badges for available, requested and pending titles
- Search with poster results
- Movie and series details with recommendations
- Request a movie, or pick seasons of a series, including 4K when the server and the user allow it
- See when a title is already requested, by you or by someone else
- Download progress for requested titles on their way, from Seerr's view of the Radarr and Sonarr queues
- My requests, filtered by status, with editing of pending series requests and cancelling of pending requests
- Clear messages for unlinked accounts, missing permissions, quotas and an unreachable Seerr
- Follows the active Jellyfin theme on desktop and phone screens, and in the Jellyfin Android app

## Requirements

- Jellyfin 12
- [Seerr Proxy](https://github.com/voc0der/jellyfin-plugin-seerr-proxy), connected to Seerr
- [JavaScript Injector](https://github.com/n00bcodr/Jellyfin-JavaScript-Injector), which loads the page into Jellyfin Web
- Jellyfin users imported into Seerr. Users who are not linked see a message instead of the page

## Installation

### Plugin Catalog

1. Open **Dashboard -> Plugins -> Repositories**
2. Add `https://raw.githubusercontent.com/voc0der/jellyfin-plugin-seerr-integration/main/manifest.json`
3. Install **Seerr Integration** from **Catalog**
4. Install **Seerr Proxy** and **JavaScript Injector** if they are not installed yet
5. Restart Jellyfin

> [!NOTE]
> Full repository of this author's plugins: [voc0der/jellyfin-plugins](https://github.com/voc0der/jellyfin-plugins).

### Manual Install

1. Download the latest ZIP from the releases page
2. Extract it into your Jellyfin plugins directory
3. Restart Jellyfin

## Setup

1. Set up Seerr Proxy with your Seerr URL and API key, and enable it
2. Import your Jellyfin users in Seerr
3. Open **Dashboard -> Plugins -> Seerr Integration** and check that every status line is green
4. Reload Jellyfin Web. **Requests** appears in the navigation

The settings page has a switch to show or hide the Requests page, and the menu hint: whether it shows, what it says, and a button to show it again to everyone who already dealt with it. What each user may request is set in Seerr, per user, as usual.

## How requests are attributed

The page sends every Seerr call to Seerr Proxy with the user's own Jellyfin session. The proxy finds that user's linked Seerr account and makes the call as that account. The page never sends a user id and never talks to Seerr directly, and Seerr's API key stays on the server. Details are in [docs/DESIGN.md](docs/DESIGN.md).

## Matching a custom theme

The menu hint takes its colours from Jellyfin's theme. A theme set in **Branding -> Custom CSS**
that brings its own palette can colour the hint with four variables, added after the theme's
`@import`. For [Zombie](https://github.com/MakD/zombie-release), for example:

```css
:root {
  --plugin-hint-accent: rgb(var(--accent));
  --plugin-hint-background: rgb(var(--dark));
  --plugin-hint-text: rgb(var(--white-off));
  --plugin-hint-border: rgb(var(--dark-highlight));
}
```

Seerr Integration and Arr Calendar read the same four, so one block themes both hints.

## Build Manually

See [CONTRIBUTING.md](CONTRIBUTING.md) for development information.
