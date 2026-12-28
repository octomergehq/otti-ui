# otti-ui

Octomerge's web app: the interface people use at [octomerge.dev](https://octomerge.dev) and inside
[the desktop app](https://github.com/octomergehq/otti-desktop). It is a React single-page app that talks to an Octomerge
server's API. This repository holds its source, so that you can read it, build it, and run your own build in a build
from source of the desktop app.

The server serves its own copy of this app, built from the same source; this repository is that source as of a
release.

## What's here

| Path | What it is |
| --- | --- |
| `src/` | The app: its document (`src/index.html`), pages (`src/routes/`), features (`src/app/`), components, and the landing and legal pages' sources |
| `shared/` | The modules the app shares with the server: the conversation's shapes, settings, limits |
| `contract.ts` | The server's API, endpoint by endpoint, as the app calls it |
| `styles/` | The global styles and logos |
| `scripts/generate-app-routes.ts` | Generates the route tree (`src/route-tree.gen.ts`) from `src/routes/` |
| `build.ts`, `dev.ts` | The build and the development server |

The app also uses `@ricsam/r5d-api`, the API client and protocol modules that Octomerge's command-line clients share
([octomergehq/otti](https://github.com/octomergehq/otti)). `package.json` pins the release that matches this source;
`.npmrc` installs it, and the other `@ricsam` and `@octomerge` packages, from `https://npm.octomerge.dev`.

## Build

You need [Bun](https://bun.sh) 1.3 or newer. The repository has no lockfile: `bun install` resolves every version, and
`bunfig.toml` has it take only versions published at least 3 days ago, except packages the maintainers publish
themselves, such as `@ricsam/r5d-api`.

```sh
bun install
bun run typecheck   # generates the route tree, then type-checks
bun run build       # builds the app into dist/
```

`dist/` is a static site: `index.html`, the app's scripts and styles, and Monaco's editor files under `monaco/`.
Whatever serves it must answer `index.html` for every path without a file extension (the app's pages), and pass
`/api/` and `/preview-api/` to the server the app talks to. The diffs' workers (`parse-worker-*.js`,
`highlight-worker-*.js` and `diff-worker-*.js`) compute and color diffs with WebAssembly, which the app's pages
refuse: serve them with their own policy, `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'` (as `bun run
dev` does), or with none. Served with the pages' policy, diffs are computed with JavaScript and colored by the page
itself, slower.

`bun run build` names the product Octomerge, links Octomerge's manual, issues and community, and says where
Octomerge is built. Your own build names its own (see [License and trademarks](#license-and-trademarks)):

| Variable | Default | What it sets |
| --- | --- | --- |
| `OTTI_UI_PRODUCT_NAME` | `Octomerge` | The name the window title and the app use |
| `OTTI_UI_WORDMARK` | `octo/merge` | The header's wordmark as `BASE/ACCENT`; with another product name, that name |
| `OTTI_UI_PRODUCT_URL` | `https://octomerge.dev` | The address link previews of the document name; empty: none |
| `OTTI_UI_DOCS_ORIGIN` | `https://docs.octomerge.dev` | The manual that Settings links to |
| `OTTI_UI_ISSUES_URL` | Octomerge's issues | Where "Report a problem" goes; empty: no such item |
| `OTTI_UI_COMMUNITY_PATH` | `/discord` | The community link's path on the server; empty: none |
| `OTTI_UI_LEGAL_PAGES` | `true` | Whether the server has legal pages for the app to link |
| `OTTI_UI_BUILT_IN` | `Stockholm` | Where the product is built, which the signed-out footer names after the copyright; with another product name, none; empty: none |
| `OTTI_UI_LANDING_PAGE` | `true` | Whether the sign-in card shows the product's selling points, one line at a time; `false`: its tagline alone |

## Run your build in the desktop app

Official builds of the desktop app always show the connected server's own web app. A build from source of
[the desktop app](https://github.com/octomergehq/otti-desktop) (a "fork build", the default for any build from source)
can show your build instead:

1. Build and start the desktop app from its repository (see its README), and sign in to your server.
2. Build this app (`bun run build`), or serve it with `bun run dev`, which builds it, serves `dist/` at
   `http://127.0.0.1:4300/`, and with `--watch` builds again when the sources change (reload the window to see it).
3. In the app, open Settings → This computer → UI source, choose **A local UI**, and enter the absolute path of
   `dist/`, or `http://127.0.0.1:4300`. Choose **Use**: the window reloads with your build.

The desktop serves your build on `127.0.0.1` itself and passes its `/api/` requests to the connected server with its
sign-in: the page never holds a token. To go back, choose **This server's web app**.

## Forks follow the server

The app is a client of the server's API (`contract.ts`). The server changes its API with its own releases, and the
web app it serves always matches it; your build doesn't update itself. Build from the commit that matches the server
you use, and rebuild when it updates: a build from older or newer source may call endpoints the server doesn't have,
or miss what it needs. A build you run never reloads itself to follow the server's own web app.

## License and trademarks

otti-ui is licensed under the MIT License ([LICENSE](LICENSE)).

The license grants no rights to the Octomerge and Otti names or logos, which are trademarks. A build you publish or
offer to others needs a name and logos of its own: set the variables above, and replace the logos in `styles/logos/`
and the landing page's pictures. The landing page's fonts and some of its pictures are third-party works under their
own licenses (`src/landing/fonts/LICENSE.md`, `src/landing/assets/LICENSES.md`).
