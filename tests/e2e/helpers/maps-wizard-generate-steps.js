/**
 *
 * Reldens - MapsWizardGenerateSteps
 *
 * Generates maps through the administration maps wizard for the specs: loads a generator example data file of the
 * installed @reldens/tile-map-generator package, posts a generate request with the session CSRF token, and removes the
 * generated map files of a map name from the generated folder.
 *
 */

const { projectRequire } = require('../../project-require');
const { AdminPanelSession } = require('./admin-panel-session');
const { TimeConstants } = require('./time-constants');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { sc } = projectRequire('@reldens/utils');

class MapsWizardGenerateSteps
{

    static EXAMPLES_PATH = FileHandler.joinPaths(
        process.cwd(),
        'node_modules',
        '@reldens',
        'tile-map-generator',
        'examples'
    );

    /**
     * @param {string} examplesFolder
     * @param {string} fileName
     * @returns {Object|false}
     */
    static fetchExampleData(examplesFolder, fileName)
    {
        return FileHandler.fetchFileJson(
            FileHandler.joinPaths(MapsWizardGenerateSteps.EXAMPLES_PATH, examplesFolder, fileName)
        );
    }

    /**
     * @param {Object} page
     * @param {Object} gameConfig
     * @param {boolean} longRun
     * @param {string} mapsWizardAction
     * @param {Object} generatorData
     * @returns {Promise<Object>}
     */
    static async postGenerate(page, gameConfig, longRun, mapsWizardAction, generatorData)
    {
        return await page.request.post(AdminPanelSession.adminPath(gameConfig)+'/maps-wizard', {
            multipart: {
                _csrf: await AdminPanelSession.fetchCsrfToken(page),
                mainAction: 'generate',
                mapsWizardAction,
                generatorData: sc.toJsonString(generatorData)
            },
            maxRedirects: 0,
            timeout: TimeConstants.forLongRun(TimeConstants.MAPS_GENERATION, longRun)
        });
    }

    /**
     * @param {Object} page
     * @param {Object} gameConfig
     * @param {boolean} longRun
     * @param {Object} generatorData
     * @returns {Promise<Object>}
     */
    static async postCompositeGenerate(page, gameConfig, longRun, generatorData)
    {
        return await MapsWizardGenerateSteps.postGenerate(
            page,
            gameConfig,
            longRun,
            'elements-composite-loader',
            generatorData
        );
    }

    /**
     * @param {string} generatedPath
     * @param {string} mapName
     */
    static removeGeneratedMapFiles(generatedPath, mapName)
    {
        for(let fileName of FileHandler.readFolder(generatedPath)){
            if(0 === fileName.indexOf(mapName)){
                FileHandler.remove(FileHandler.joinPaths(generatedPath, fileName));
            }
        }
    }

}

module.exports.MapsWizardGenerateSteps = MapsWizardGenerateSteps;
