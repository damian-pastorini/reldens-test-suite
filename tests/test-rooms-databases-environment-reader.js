/**
 *
 * Reldens - Test Rooms Databases Environment Reader
 *
 * Tests the rooms databases read from RELDENS_ROOMS_DATABASES into the server configuration: the configured URLs are
 * kept as they are and a missing variable gives an empty value, so the names are checked on no other server.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { EnvironmentVariablesReader } = projectRequire('./lib/game/server/environment-variables-reader');
const { EnvironmentValuesRestorer } = require('./fixtures/environment-values-restorer');

class TestRoomsDatabasesEnvironmentReader extends BaseTest
{

    async readRoomsDatabases(environmentValue)
    {
        return await EnvironmentValuesRestorer.runWith(
            {RELDENS_ROOMS_DATABASES: environmentValue},
            () => EnvironmentVariablesReader.fetchConfigServerFromEnvironmentVariables().rooms.databases
        );
    }

    async testTheRoomsDatabasesAreReadFromTheEnvironment()
    {
        await this.test('the rooms databases are read from the environment and are empty when not set', async () => {
            this.assert.deepStrictEqual(
                [
                    await this.readRoomsDatabases('http://server-b:8080,http://server-c:8080'),
                    await this.readRoomsDatabases(false)
                ],
                ['http://server-b:8080,http://server-c:8080', '']
            );
        });
    }

}

module.exports.TestRoomsDatabasesEnvironmentReader = TestRoomsDatabasesEnvironmentReader;
