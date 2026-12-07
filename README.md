[![Reldens - GitHub - Release](https://www.dwdeveloper.com/media/reldens/reldens-mmorpg-platform.png)](https://github.com/damian-pastorini/reldens)

# Reldens - Test Suite

Every Reldens test in one package: the unit and integration tests, the Playwright e2e suite, the test sample data
and the load test bot (`@colyseus/loadtest`). Reldens lists it as a devDependency, so the engine package only keeps
the scripts that call it and its own `tests/config.json`.

## How it works

The tests always run from the folder of the tested Reldens project (the reldens checkout root):

- The project `package.json` scripts call the suite runners
  (`node node_modules/@reldens/test-suite/tests/default/run-default.js`, `.../tests/e2e/run-tests.js`).
- `tests/project-require.js` gives every test `projectRequire`, a `require` created at the project folder: the tests load
  the project files (`projectRequire('./lib/rooms/server/scene')`, `./generated-entities/...`, `./package.json`) and
  the project packages (`projectRequire('@reldens/utils')`, `p2`, `@colyseus/sdk`...) from there, so they use the same
  module instances as the server they test (one events manager singleton), also when the suite is a `file:` link to
  another folder. `suiteRoot` is the folder the project resolves `@reldens/test-suite` to, the tests read their own
  fixtures, assets and test data from it.
- The suite own packages, `@playwright/test` and `@colyseus/loadtest`, are plain `require()` calls.
- The project keeps `tests/config.json` (gitignored, one per checkout: its test database, ports and the `serverPath`
  app the self-hosted runs boot) and receives every output in `test-results/`.
- The database reset reads the schema and the production data from the project `migrations/production/` and the test
  data from the suite `migrations/reldens-test-sample-data-v4.0.0.sql` (the production sample data plus the test-only
  rows, ids 100+ and 1001+; every sample data change goes to both files).

## Setup

```bash
# in the reldens checkout, with "@reldens/test-suite" in its devDependencies
npm install
# creates tests/config.json from the suite tests/config.json.dist (kept when it already exists)
npx reldens-test-suite createTestsConfig
# the browser of the e2e suite
npx playwright install chromium
```

Edit `tests/config.json`: its own `dbName`, `port` and the `serverPath` app (a Reldens project with `reldens` installed
from the checkout).

## Running the tests

ALL TESTS (UNIT, INTEGRATION, E2E) MUST ALWAYS RUN IN THEIR OWN SELF-HOSTED ENVIRONMENT, from the reldens checkout:

```bash
# unit and integration tests: resets the tests/config.json database and boots its own server from the serverPath app
# on the tests/config.json port + 100 (RELDENS_TESTS_CONFIRMED=1 skips the confirmation)
RELDENS_TESTS_CONFIRMED=1 npm run test:default
npm run test:default -- --filter="test-name" --break-on-error
# unit tests only: no database reset, no server, the integration tests (isIntegration) are skipped
npm run test:unit
# e2e: the Playwright globalSetup boots its own servers on a production database rebuilt by --db-reset
npm run test:e2e -- --db-reset=<tests/config.json dbName>
npm run test:e2e -- --db-reset=<dbName> --filter="spec title"
# isolated parallel run with its own database, ports and results folder
npm run test:e2e -- --instance=p1 --db-reset=<dbName>_p1
```

Never run `npm test` in a checkout: it targets an external server on the `tests/config.json` port that nothing starts.
See `.claude/e2e-testing-guide.md` for the e2e flags, instances, parallel spec groups, the app under test and every
spec group.

## Load test bot

```bash
# in a Reldens game project with this package in its devDependencies
npx reldens-test-suite copyLoadTestBot
withMovement=3000 withChat=10000 node theme/plugins/bot.js --numClients 50 --room reldens-bots-forest --endpoint http://localhost:8080
```

`copyLoadTestBot` copies `theme/plugins/bot.js` into the project, where it requires `reldens` from the project
`node_modules`.

## Folders

- `tests/` - unit and integration test classes (`test-*.js`), their runners, `fixtures/` and `default/` (self-hosted).
- `tests/e2e/` - Playwright specs, `helpers/`, `assets/`, the runner (`run-tests.js`) and `playwright.config.js`.
- `migrations/` - the test sample data.
- `theme/plugins/bot.js` - the load test bot.
- `bin/reldens-test-suite.js` - `createTestsConfig` and `copyLoadTestBot`.

---

Need something specific?

[Request a feature here: https://www.reldens.com/features-request](https://www.reldens.com/features-request)

---

### [Reldens](https://github.com/damian-pastorini/reldens/ "Reldens")

##### [By DwDeveloper](https://www.dwdeveloper.com/ "DwDeveloper")
