# Honey

Honey is a self-hosted dashboard for people who run their own apps and services. Use the classic dashboard as a simple launcher, or add the private Library to give signed-in users a personal Home and a searchable catalog.

[Quick start](#quick-start) · [Signed-in Library](#signed-in-library) · [Configuration](#configuration) · [Upgrades](#upgrades-and-backups) · [Development and support](#development-and-support)

![Honey Library Home on desktop](docs/images/library-desktop.jpg)

[Phone preview](docs/images/library-mobile.jpg) · [Dark desktop](docs/images/library-dark-desktop.jpg) · [Dark phone](docs/images/library-dark-mobile.jpg) · [Classic dashboard](docs/images/classic-desktop.jpg)

## Features

- **Home** brings pinned apps and project workspaces together. Administrators can keep a categorized working set of tools in their browser.
- **Directory** lets people browse and search services they can access. One app can group multiple environments, launch links, API addresses, guides, and repositories.
- **AI** collects the AI apps, model gateways, speech tools, and provider consoles available to the signed-in user. The view appears when the catalog contains relevant tools.
- **Sharing** lets an administrator grant access to one destination by role or individual account. The app appears in the recipient’s pins and opens with the destinations they can access. Recipients can unpin the app themselves.

Home, AI, and Directory switch in place and support browser Back and Forward. Honey supports English and Italian, with light, dark, and system appearance settings.

## Quick start

Start the classic dashboard for local use. This example binds the port to loopback. The image supports Linux AMD64 and ARM64.

```sh
mkdir -p config
docker run --name honey --restart unless-stopped \
  -p 127.0.0.1:4173:4173 \
  -v "$PWD/config:/app/dist/config" \
  ghcr.io/yoshovski/honey:v2.4.1-yoshovski7
```

Open [localhost:4173](http://localhost:4173). The container creates a starter `config/config.json` in the mounted directory when it is missing. Edit it to replace the example services with your own. Choose a versioned image from [GitHub Releases](https://github.com/yoshovski/honey/releases) when deploying or upgrading. A [basic Compose file](docker-compose.yaml) is also available.

## Signed-in Library

The private Library needs Honey’s Node server, an OIDC identity provider, and an authentication proxy that forwards the signed ID token as an Authorization bearer token. The included [Zitadel and oauth2-proxy Compose template](docker-compose.zitadel.yaml) is a starting point for your own domains and credentials.

### 1. Configure sign-in

1. Create a Zitadel project and a confidential web application using the authorization code flow. Enable refresh tokens and configure the project to include user roles in the ID token. Assign `admin` to catalog administrators and create the roles you want to use as sharing audiences.
2. Register `https://honey.example.com/oauth2/callback` for sign-in and `https://honey.example.com/` for sign-out. Replace `honey.example.com` with your dashboard hostname.
3. Set `ZITADEL_HOST` and `HONEY_HOST` to your bare hostnames. The Compose template derives the HTTPS issuer, public origin, callback, cookie domain, and sign-out allowlist from them. Supply `ZITADEL_CLIENT_ID`, `ZITADEL_CLIENT_SECRET`, and `OAUTH2_COOKIE_SECRET` through your stack environment. Keep real credentials out of source control.
4. Route the HTTPS public origin to oauth2-proxy on port `4180`. Keep Honey on the internal network, with oauth2-proxy forwarding to `http://honey:4173/`. Enable forwarding of the ID token with `OAUTH2_PROXY_PASS_AUTHORIZATION_HEADER=true`.

| Honey environment variable | Value |
| --- | --- |
| `OIDC_ISSUER` | HTTPS issuer URL that issued the ID token |
| `OIDC_CLIENT_ID` | Client ID used by oauth2-proxy and expected in the token audience |
| `OIDC_ROLES_CLAIM` | Exact role claim name. Defaults to `urn:zitadel:iam:org:project:roles`. If Zitadel emits a project-specific claim, use its full name, such as `urn:zitadel:iam:org:project:<project-id>:roles`. |
| `PUBLIC_URL` | Canonical public origin, such as `https://honey.example.com`. This is also the origin expected for Library writes. |
| `HONEY_LIBRARY_FILE` | Absolute catalog path inside the container |

### 2. Mount the catalog

Copy the [example catalog](examples/catalog.example.json) into a private directory on the Docker host. Save it as `catalog.json`, replace the placeholder destinations, and align its audiences with the role names in your identity provider. The catalog requires `services`, `gear`, and `home` arrays. The optional `portal` object configures categories, workspaces, audiences, and the AI view.

Add the Library directory to the Honey service alongside the existing dashboard config mount and sign-in variables. Keep it outside the web root and give the container write access. Honey updates the catalog by replacing the file, so mount the directory.

```yaml
services:
  honey:
    volumes:
      - /absolute/path/config:/app/dist/config
      - /absolute/path/honey-data:/var/lib/honey
    environment:
      HONEY_LIBRARY_FILE: /var/lib/honey/catalog.json
```

For Compose, the [Library overlay](docker-compose.library.yaml) adds the same mount and variable. Set `HONEY_LIBRARY_DIR` to the host directory, then run this command with your configured sign-in template.

```sh
docker compose -f docker-compose.zitadel.yaml -f docker-compose.library.yaml up -d
```

In Portainer, add the mount and variable to the existing Honey service. Use the absolute path on the Docker node running the container.

### 3. Check access

Sign in as an administrator and open Home and Directory. **Add link** should be available. Share a harmless test destination with a second account and check its pinned apps. Use a third account outside the share to check that the destination stays private.

Honey verifies the ID token and filters catalog data on the server. Library management requires the `admin` role. A destination can match an allowed role or an individual OIDC subject. With neither grant configured, the destination is visible to signed-in users. Each linked service still applies its own authentication and permissions.

## Configuration

Use `config/config.json` for site settings such as the display name and logo. The shipped [starter configuration](public/config/config.json) lists the available defaults and shows the classic dashboard’s `services` and `gear` structure. With the Library enabled, destinations come from the mounted catalog.

- **Branding.** Set `ui.name` and `ui.icon`. For a custom logo, put the image in the mounted config directory and use a path such as `/config/logo.png`.
- **Language.** Optional `config.en.json` and `config.it.json` files can customize the site configuration per locale. Honey tries the requested locale, then English, then `config.json`. Keep the same structure and permissions in each file.
- **Appearance.** Set `ui.dark_mode` to `Auto`, `Off`, or `On` for the default. People can choose their appearance in Settings. The Library has its own light and dark wallpapers. Classic dashboard wallpaper settings use `ui.wallpaper` and `ui.wallpaper_dark`.
- **Private artwork.** Keep app marks and workspace covers under `assets/marks` and `assets/covers` next to `catalog.json`. Catalog references use `/marks/<filename>` and `/covers/<filename>`.
- **Availability indicators.** Set an explicit `healthUrl` on a service to show its status when availability indicators are enabled. Honey checks this URL from the browser, so it must be reachable and permit the request where CORS applies.

## Upgrades and backups

Back up the entire Library directory, including `catalog.json`, `catalog.json.pins-*.json`, and `assets/`. Keep its filename and OIDC issuer stable, since saved pins are keyed by issuer and account subject and stored next to that filename. Use one Honey container to write to each catalog directory.

Pull the versioned image and recreate the Honey container with the existing mounts and settings. After upgrading, confirm that signed-in Home loads and check a share with a recipient. An HTTP success from `/healthz` checks the running server. The signed-in view checks that the catalog and identity setup work together.

If you see the classic dashboard when you expected the Library, check the deployed `HONEY_LIBRARY_FILE` value and its mounted directory. If you can sign in but the admin controls are missing, check the account’s `admin` assignment and the exact `OIDC_ROLES_CLAIM` name.

## Optional Jarvis integration

Set `JARVIS_API_URL` and `JARVIS_API_TOKEN` to connect a separately deployed Jarvis Core. Limit access through `jarvis.roles` in the site configuration. The default allows `admin`. Honey forwards verified user identity to Core and supports streaming responses. For voice, enable WebSocket upgrades through the reverse proxy and use the same public origin as the dashboard.

## Development and support

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run build
npm start
```

Honey uses browser JavaScript and CSS, Vite for builds, and a Node.js HTTP server. The build writes to `dist/`. The server runs on port `4173` by default and reads site configuration from `dist/config/`. Use `npm run dev` for frontend development. Test sign-in, private routing, and catalog writes through the Node server. The [HTTP integration tests](test/private-catalog-http.test.mjs) use a disposable catalog and a synthetic OIDC issuer on loopback.

For installation and upgrade questions, start with the configuration sections above and the [release notes](https://github.com/yoshovski/honey/releases). Submit code or documentation changes through a [pull request](https://github.com/yoshovski/honey/pulls). Contact the maintainer privately about anything involving credentials, account permissions, or private catalog data.

## Credits

[yoshovski](https://github.com/yoshovski) maintains this fork of [dani3l0/honey](https://github.com/dani3l0/honey). Honey uses Quicksand, Material Symbols Rounded, and [Instrument Sans](public/type/OFL.txt).
