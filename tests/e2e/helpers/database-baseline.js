/**
 *
 * Reldens - Database Baseline
 *
 * The whole tests database as it is when the run is ready to start, so every e2e test starts with exactly the same
 * stored rows whatever the earlier ones did. The capture copies every table to its own baseline table in the same
 * database (the names start with TABLES_PREFIX, the copies of an earlier run are replaced) and the restore compares the
 * checksum of every table with the one of its copy, replaces all the rows of the tables that changed in one transaction
 * and compares them again: a table that still differs is an error, a process of an earlier test is still writing. The
 * rows keep their ids and dates, and the new ids of a test are never used again by the next ones. It uses its own
 * connection, and the servers that share the database also share the copies.
 *
 */

const { projectRequire } = require('../../project-require');
const { Utils } = require('../../utils');
const { ErrorManager, Logger } = projectRequire('@reldens/utils');

class DatabaseBaseline
{

    static TABLES_PREFIX = 'e2e_baseline_';
    static dataServer = false;
    static tablesNames = [];

    static async capture(config)
    {
        if(!DatabaseBaseline.dataServer){
            DatabaseBaseline.dataServer = Utils.createDataServer(config);
            await DatabaseBaseline.dataServer.connect();
        }
        DatabaseBaseline.tablesNames = (await DatabaseBaseline.dataServer.rawQuery('SHOW TABLES')).map(
            tableRow => Object.values(tableRow).pop()
        ).filter(tableName => !tableName.startsWith(DatabaseBaseline.TABLES_PREFIX));
        for(let tableName of DatabaseBaseline.tablesNames){
            let baselineName = DatabaseBaseline.TABLES_PREFIX+tableName;
            await DatabaseBaseline.dataServer.rawQuery(
                'DROP TABLE IF EXISTS `'+baselineName+'`;'
                +'CREATE TABLE `'+baselineName+'` LIKE `'+tableName+'`;'
                +'INSERT INTO `'+baselineName+'` SELECT * FROM `'+tableName+'`;'
            );
        }
        Logger.info('[database-baseline] Captured '+DatabaseBaseline.tablesNames.length+' tables.');
    }

    static async fetchChangedTables()
    {
        let checksums = {};
        let comparedNames = DatabaseBaseline.tablesNames.flatMap(
            tableName => ['`'+tableName+'`', '`'+DatabaseBaseline.TABLES_PREFIX+tableName+'`']
        );
        for(let checksumRow of await DatabaseBaseline.dataServer.rawQuery('CHECKSUM TABLE '+comparedNames.join(', '))){
            checksums[checksumRow.Table.split('.').pop()] = checksumRow.Checksum;
        }
        return DatabaseBaseline.tablesNames.filter(
            tableName => checksums[tableName] !== checksums[DatabaseBaseline.TABLES_PREFIX+tableName]
        );
    }

    static async restore()
    {
        let changedTables = await DatabaseBaseline.fetchChangedTables();
        if(0 === changedTables.length){
            return changedTables;
        }
        await DatabaseBaseline.dataServer.rawQuery(
            'SET FOREIGN_KEY_CHECKS = 0; START TRANSACTION;'
            +changedTables.map(
                tableName => 'DELETE FROM `'+tableName+'`;'
                    +'INSERT INTO `'+tableName+'` SELECT * FROM `'+DatabaseBaseline.TABLES_PREFIX+tableName+'`;'
            ).join('')
            +'COMMIT; SET FOREIGN_KEY_CHECKS = 1;'
        );
        let differentTables = await DatabaseBaseline.fetchChangedTables();
        if(0 < differentTables.length){
            ErrorManager.error('The tables are not back to the baseline: '+differentTables.join(', '));
        }
        Logger.info('[database-baseline] Restored tables: '+changedTables.join(', '));
        return changedTables;
    }

}

module.exports.DatabaseBaseline = DatabaseBaseline;
