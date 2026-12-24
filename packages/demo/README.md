# Cubica Demo

The demo is a standalone Vite application in the pnpm workspace. It owns the
browser-facing HTML shell and static YAML assets; it will become the integration
point for the engine and editor-facing interactions.

## Development

From the repository root:

- `pnpm --filter @cubica/demo dev` — start the local development server.
- `pnpm --filter @cubica/demo build` — type-check and build the static site.
- `pnpm --filter @cubica/demo preview` — preview the production build.

YAML files under `public/assets` are copied unchanged to the build output. The
starter scene is a placeholder asset, not yet a validated engine scene schema.
The viewport is currently a static mount-point shell and does not import or run
the engine.

## GitHub Pages

The `Deploy demo to GitHub Pages` workflow builds this package when changes are
pushed to `main` and deploys `packages/demo/dist`. The Vite base path is set to
`/cubica/` in GitHub Actions for the repository Pages URL.
