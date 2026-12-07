## Package Overview

**@reldens/test-suite** holds every Reldens test: the unit and integration test classes, the Playwright e2e suite,
the test sample data and the load test bot. Reldens lists it as a devDependency and runs it from the reldens checkout
folder; the suite owns `@playwright/test` and `@colyseus/loadtest`.

## Key Commands

Run from the tested reldens checkout, never from this folder:

```bash
# unit and integration, self-hosted (resets the tests/config.json database and boots its own server)
RELDENS_TESTS_CONFIRMED=1 npm run test:default
# unit only: no database reset, no server
npm run test:unit
# e2e, self-hosted (the Playwright globalSetup boots its own servers)
npm run test:e2e -- --db-reset=<tests/config.json dbName>
# creates the checkout tests/config.json from tests/config.json.dist
npx reldens-test-suite createTestsConfig
# copies theme/plugins/bot.js into a game project
npx reldens-test-suite copyLoadTestBot
```

**ALL TESTS (UNIT, INTEGRATION, E2E) MUST ALWAYS RUN IN THEIR OWN SELF-HOSTED ENVIRONMENT.** Never `npm test` in a
checkout: it targets an external server on the `tests/config.json` port that nothing starts.

## Architecture

- `process.cwd()` is the tested project root: the checkout `tests/config.json`, `test-results/`, `lib/`,
  `migrations/production/` and `theme/` are read from it.
- `tests/project-require.js`:
  - `projectRequire` loads every project file (`projectRequire('./lib/...')`, `./generated-entities/...`,
    `./package.json`) and every project package (`@reldens/utils`, `@reldens/server-utils`, `p2`, `@colyseus/sdk`...)
    from the project folder, so the tests share the module instances of the tested server (one
    `EventsManagerSingleton`), also when the suite is a `file:` link resolved to this folder.
  - `suiteRoot` is the folder the project resolves `@reldens/test-suite` to: the suite fixtures, assets, specs, the
    forked server-2 script, the Playwright config and the test data are read from `suiteRoot`.
  - Only the suite own packages (`@playwright/test`, `@colyseus/loadtest`) and the node builtins use a plain `require()`.
    A new test requires a project file or package through `projectRequire`, never a relative `../lib` path.
- `tests/default/run-default.js` runs every `tests/test-*.js` class (`BaseTest`), `tests/e2e/run-tests.js` launches the
  suite Playwright CLI with `tests/e2e/playwright.config.js`.
- `tests/e2e/game-data.json` is the committed snapshot the e2e globalSetup rewrites on every default run.
- `migrations/reldens-test-sample-data-v4.0.0.sql` is the reldens `migrations/production/reldens-sample-data-v4.0.0.sql`
  plus the test-only rows (ids 100+ and 1001+): every sample data change goes to both files in the same change.

See `.claude/e2e-testing-guide.md` for the e2e commands, flags, instances, parallel spec groups, the app under test and
every spec group, and the reldens `CLAUDE.md` and `.claude/` documents for the engine flows the tests cover.
