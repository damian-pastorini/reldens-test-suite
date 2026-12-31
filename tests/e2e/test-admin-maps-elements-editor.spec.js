/**
 *
 * Reldens - Test Admin Maps Elements Editor
 *
 * Tests the map elements editor of the administration panel on the panel path the server runs with
 * (RELDENS_ADMIN_ROUTE_PATH): a map generated through the maps wizard page opens in the editor with its "Edit Map
 * Elements" button, and the room view reads the backups of its map, both without any request answered as not found.
 *
 */

const { BaseE2eTest } = require('./base-e2e-test');
const { AdminPanelSession } = require('./helpers/admin-panel-session');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { Login } = require('./helpers/login');
const { MapsWizardGenerateSteps } = require('./helpers/maps-wizard-generate-steps');
const { TimeConstants } = require('./helpers/time-constants');
const { Selectors } = require('./selectors');
const { ServerPathResolver } = require('../server-path-resolver');
const { projectRequire } = require('../project-require');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestAdminMapsElementsEditor
{

    static MAP_NAME = 'e2e-elements-editor-map';
    static STRATEGY = 'elements-composite-loader';
    static BACKUPS_LIST_ROUTE = '/maps-elements-editor/api/list-backups';
    static NOT_FOUND_STATUS = 404;
    static EDITOR_STATE = (button) => {
        return {
            isOpen: button.editorInstance.listenersAttached,
            lastError: button.editorInstance.jsonFetcher.lastError?.message || ''
        };
    };

    static recordNotFoundPaths(page)
    {
        let notFoundPaths = [];
        page.on('response', (response) => {
            if(TestAdminMapsElementsEditor.NOT_FOUND_STATUS === response.status()){
                notFoundPaths.push(new URL(response.url()).pathname);
            }
        });
        return notFoundPaths;
    }

    static removeMapFiles(gameConfig)
    {
        let generatedPath = FileHandler.joinPaths(
            ServerPathResolver.resolve(gameConfig.serverPath),
            'generate-data',
            'generated'
        );
        for(let folder of [generatedPath, FileHandler.joinPaths(generatedPath, 'backups')]){
            MapsWizardGenerateSteps.removeGeneratedMapFiles(folder, TestAdminMapsElementsEditor.MAP_NAME);
        }
    }

    static async generateMapInThePage(page, gameConfig, longRun)
    {
        let generatorData = MapsWizardGenerateSteps.fetchExampleData(
            'layer-elements-composite',
            'map-composite-data.json'
        );
        generatorData.mapName = TestAdminMapsElementsEditor.MAP_NAME;
        await page.goto(AdminPanelSession.adminPath(gameConfig)+'/maps-wizard');
        await page.locator('input[name="mapsWizardAction"][value="'+TestAdminMapsElementsEditor.STRATEGY+'"]').check();
        await page.locator('#generatorData').fill(sc.toJsonString(generatorData));
        await page.locator('.button-maps-wizard').click();
        await page.locator(Selectors.admin.dialogConfirm+':visible').click({noWaitAfter: true});
        let editButton = page.locator(
            '.edit-elements-btn[data-map-name="'+TestAdminMapsElementsEditor.MAP_NAME+'"]'
        );
        await expect(editButton, 'The generated map is listed with its edit button').toBeVisible(
            { timeout: TimeConstants.forLongRun(TimeConstants.MAPS_GENERATION, longRun) }
        );
        return editButton;
    }

    static async runGeneratedMapTest(page, screenshots, gameConfig, longRun)
    {
        await AdminPanelSession.loginAsAdmin(page, gameConfig, longRun);
        let editButton = await TestAdminMapsElementsEditor.generateMapInThePage(page, gameConfig, longRun);
        let notFoundPaths = TestAdminMapsElementsEditor.recordNotFoundPaths(page);
        await editButton.click();
        await expect(editButton, 'The edit button turns into the close one').toHaveText(
            'Close Map Editor',
            { timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun) }
        );
        let editorState = await editButton.evaluate(TestAdminMapsElementsEditor.EDITOR_STATE);
        await screenshots.capture(page, 'maps-elements-editor');
        TestAdminMapsElementsEditor.removeMapFiles(gameConfig);
        expect({editorState, notFoundPaths}, 'The generated map opens in the editor').toEqual(
            {editorState: {isOpen: true, lastError: ''}, notFoundPaths: []}
        );
        await expect(page.locator('.maps-elements-editor'), 'The editor is displayed').toBeVisible();
    }

    static async runRoomBackupsTest(page, gameConfig, longRun)
    {
        await AdminPanelSession.loginAsAdmin(page, gameConfig, longRun);
        let room = [
            ...await E2eSeedAndRestoreApi.loadRows(gameConfig, 'rooms', {name: Login.FOREST_ROOM_NAME})
        ].shift();
        let backupsResponse = page.waitForResponse(
            (response) => response.url().includes(TestAdminMapsElementsEditor.BACKUPS_LIST_ROUTE),
            { timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun) }
        );
        await page.goto(AdminPanelSession.adminPath(gameConfig)+'/rooms/view?id='+room.id);
        let response = await backupsResponse;
        expect(
            [new URL(response.url()).pathname, response.status()],
            'The room view reads the backups of its map'
        ).toEqual([AdminPanelSession.adminPath(gameConfig)+TestAdminMapsElementsEditor.BACKUPS_LIST_ROUTE, 200]);
    }

    static run()
    {
        test.describe('Admin Maps Elements Editor', () => {
            test(
                'maps wizard opens a generated map in the elements editor',
                async ({ page, screenshots, gameConfig, longRun }) => {
                    await TestAdminMapsElementsEditor.runGeneratedMapTest(page, screenshots, gameConfig, longRun);
                }
            );
            test(
                'room view reads the map backups from the administration panel path',
                async ({ page, gameConfig, longRun }) => {
                    await TestAdminMapsElementsEditor.runRoomBackupsTest(page, gameConfig, longRun);
                }
            );
        });
    }

}

TestAdminMapsElementsEditor.run();
