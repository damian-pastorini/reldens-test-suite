/**
 *
 * Reldens - ProjectRequire
 *
 * The tests run in the folder of the tested Reldens project (the reldens package root). projectRequire loads every
 * project file (./lib/..., ./generated-entities/..., ./package.json) and every project package (@reldens/utils, p2...)
 * from that folder, so the tests use the same module instances as the project, also when the suite is linked from
 * another folder (a "file:" dependency). The suite own packages (@playwright/test, @colyseus/loadtest) are required
 * directly. suiteRoot is the folder the project resolves @reldens/test-suite to, the tests, fixtures, assets and test
 * data are read from there.
 *
 */

const { createRequire } = require('node:module');

let projectRequire = createRequire(process.cwd()+'/package.json');
let { FileHandler } = projectRequire('@reldens/server-utils');

module.exports.projectRequire = projectRequire;
module.exports.suiteRoot = FileHandler.getFolderName(projectRequire.resolve('@reldens/test-suite/package.json'));
