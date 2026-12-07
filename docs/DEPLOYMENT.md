# Building and hosting Gluffy

Gluffy builds into a static browser application. Diagram editing and local persistence do not require a backend, accounts or cloud-storage APIs.

## Build

Use Node.js 22 or later:

```sh
npm ci
npm test
npm run build
```

Serve the contents of `dist/` over HTTP(S). The build includes the application, original/licensed assets, synthetic fixtures, security headers and `version.json` with source-revision information. Building does not publish anything.

## Netlify configuration

`netlify.toml` uses Node 22, publishes `dist/`, and builds with `npm run build`. Pull-request previews run `npm test && npm run build`; non-PR branch deployments are disabled by an ignore command. Publishing depends on the connected hosting project's settings.

Keep `public/_headers` and the generated header rules when changing hosts. Some static hosts require equivalent security headers configured separately.

## Browser storage

Local documents belong to an origin and browser profile. A different domain, subdomain, port or profile has a separate library. Moving the hosted app does not move existing browser records. Download native files or workspace backups before changing the address; custom libraries have separate backups.

A hosted editor is not a server backup service. Do not bundle user diagrams or workspace backups in a build. Keep private samples outside Git or in ignored `private-fixtures/`; only synthetic fixtures belong in the repository.

## Release checks and rollback

Run the automated suite and verify the built revision before publishing. Test changes to pointer/keyboard input, exports, printing and storage in a real browser; DOM simulation alone is insufficient. See [verification](VERIFICATION.md).

Use normal revert commits to undo a regression, run the checks again and verify the served revision. Retain downloaded copies of important diagrams independently of any deployment.
