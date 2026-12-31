/**
 *
 * Reldens - Test Admin Tileset Upload
 *
 * Tests the administration Tileset Analyzer upload on the running server (the e2e servers run the analyzer with skipAi):
 * the sample gravity tileset is picked in the page with the tile size, spacing and margin of its map, the analysis ends
 * with the columns, rows and image size of that map tileset, the session is saved and listed with its state, its process
 * log and its uploaded image, the reloaded page lists it, and the session deleted with its id leaves the list. A session
 * with two pictures saved with another map name and title for the first one shows both when it is loaded.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { AdminPanelSession } = require('./helpers/admin-panel-session');
const { TimeConstants } = require('./helpers/time-constants');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestAdminTilesetUpload
{

    static MAPS_PATH = FileHandler.joinPaths(process.cwd(), 'theme', 'default', 'assets', 'maps');
    static MAP_NAME = 'reldens-gravity';
    static SECOND_MAP_NAME = 'reldens-house-1-2d-floor';
    static SAVED_MAP_NAME = 'forest-level-20';
    static SAVED_MAP_TITLE = 'Forest Level 20';
    static DONE_EVENT = 'event: done';

    static tilesetPath(gameConfig)
    {
        return AdminPanelSession.adminPath(gameConfig)+'/tileset-analyzer';
    }

    static loadMapTileset()
    {
        let mapJson = FileHandler.fetchFileJson(
            FileHandler.joinPaths(TestAdminTilesetUpload.MAPS_PATH, TestAdminTilesetUpload.MAP_NAME+'.json')
        );
        expect(mapJson, 'The gravity map json is readable').toBeTruthy();
        return mapJson.tilesets[0];
    }

    static parseDoneEvent(streamText)
    {
        let doneBlock = streamText.split('\n\n').find(block => block.startsWith(TestAdminTilesetUpload.DONE_EVENT));
        expect(doneBlock, 'The upload stream ends with the done event: '+streamText).toBeTruthy();
        return sc.toJson(doneBlock.split('\ndata: ')[1], {});
    }

    static async fetchSessions(page, gameConfig)
    {
        let response = await page.request.get(TestAdminTilesetUpload.tilesetPath(gameConfig)+'/sessions');
        expect(response.status(), 'The sessions list answers').toBe(200);
        return (await response.json()).sessions;
    }

    static async uploadMapTileset(page, gameConfig, longRun, mapTileset)
    {
        await page.goto(TestAdminTilesetUpload.tilesetPath(gameConfig)+'/');
        await page.setInputFiles('#file-input', FileHandler.joinPaths(TestAdminTilesetUpload.MAPS_PATH, mapTileset.image));
        await page.fill('.param-tile-width', String(mapTileset.tilewidth));
        await page.fill('.param-tile-height', String(mapTileset.tileheight));
        await page.fill('.param-spacing', String(mapTileset.spacing));
        await page.fill('.param-margin', String(mapTileset.margin));
        return await TestAdminTilesetUpload.analyzePictures(page, longRun);
    }

    static async analyzePictures(page, longRun)
    {
        let responseTimeout = {timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)};
        let uploadResponse = page.waitForResponse(
            (response) => 'POST' === response.request().method() && response.url().endsWith('/upload'),
            responseTimeout
        );
        let saveResponse = page.waitForResponse(
            (response) => 'POST' === response.request().method() && response.url().endsWith('/save'),
            responseTimeout
        );
        await page.click('.analyze-btn');
        let doneData = TestAdminTilesetUpload.parseDoneEvent(await (await uploadResponse).text());
        let savedSession = await (await saveResponse).json();
        await expect(page.locator('.review-section'), 'The review section shows the analyzed tileset').toBeVisible(
            responseTimeout
        );
        return {doneData, savedSession};
    }

    static async runUploadTest(page, screenshots, gameConfig, longRun)
    {
        let mapTileset = TestAdminTilesetUpload.loadMapTileset();
        await AdminPanelSession.loginAsAdmin(page, gameConfig, longRun);
        let uploaded = await TestAdminTilesetUpload.uploadMapTileset(page, gameConfig, longRun, mapTileset);
        await screenshots.capture(page, 'tileset-upload-analyzed');
        let sessionId = uploaded.doneData.sessionId;
        let tileset = uploaded.doneData.tilesets[0];
        expect(
            [
                uploaded.doneData.tilesets.length,
                tileset.filename,
                tileset.imageWidth,
                tileset.imageHeight,
                tileset.tilesetColumns,
                tileset.tileRows,
                tileset.tileCount,
                uploaded.savedSession.success
            ],
            'The analyzed tileset has the image size, columns, rows and tiles of the map tileset and is saved'
        ).toEqual([
            1,
            mapTileset.image,
            mapTileset.imagewidth,
            mapTileset.imageheight,
            mapTileset.columns,
            mapTileset.tilecount / mapTileset.columns,
            mapTileset.tilecount,
            true
        ]);
        let listedSession = (await TestAdminTilesetUpload.fetchSessions(page, gameConfig))
            .find(session => session.sessionId === sessionId);
        expect(listedSession, 'The uploaded session is listed: '+sessionId).toBeTruthy();
        let listedFiles = listedSession.files.map(file => file.type+':'+file.name);
        for(let expectedFile of ['output:session-editor-state.json', 'output:_process.log', 'input:'+tileset.imageId]){
            expect(listedFiles, 'The session lists '+expectedFile).toContain(expectedFile);
        }
        let imageResponse = await page.request.get(TestAdminTilesetUpload.tilesetPath(gameConfig)+'/'+tileset.imageUrl);
        expect(imageResponse.status(), 'The uploaded image is served').toBe(200);
        await page.reload();
        await expect(
            page.locator('.generated-files-list [data-session-id="'+sessionId+'"]'),
            'The reloaded page lists the session'
        ).toHaveCount(1, {timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)});
        await screenshots.capture(page, 'tileset-upload-session-listed');
        await TestAdminTilesetUpload.deleteSession(page, gameConfig, sessionId);
        let remainingIds = (await TestAdminTilesetUpload.fetchSessions(page, gameConfig)).map(session => session.sessionId);
        expect(remainingIds, 'The deleted session leaves the list').not.toContain(sessionId);
    }

    static async deleteSession(page, gameConfig, sessionId)
    {
        let deleteResponse = await page.request.delete(TestAdminTilesetUpload.tilesetPath(gameConfig)+'/sessions/'+sessionId, {
            headers: {'x-csrf-token': await AdminPanelSession.fetchCsrfToken(page)}
        });
        expect(deleteResponse.status(), 'The session is deleted').toBe(200);
    }

    static async runSavedMapNamesTest(page, gameConfig, longRun)
    {
        await AdminPanelSession.loginAsAdmin(page, gameConfig, longRun);
        await page.goto(TestAdminTilesetUpload.tilesetPath(gameConfig)+'/');
        await page.setInputFiles('#file-input', [
            FileHandler.joinPaths(TestAdminTilesetUpload.MAPS_PATH, TestAdminTilesetUpload.MAP_NAME+'.png'),
            FileHandler.joinPaths(TestAdminTilesetUpload.MAPS_PATH, TestAdminTilesetUpload.SECOND_MAP_NAME+'.png')
        ]);
        let sessionId = (await TestAdminTilesetUpload.analyzePictures(page, longRun)).doneData.sessionId;
        let responseTimeout = {timeout: TimeConstants.forLongRun(TimeConstants.SERVER_RESPONSE, longRun)};
        let mapNames = page.locator('.tilesets-container .tileset-map-name');
        let mapTitles = page.locator('.tilesets-container .tileset-map-title');
        await expect(mapNames, 'The two uploaded pictures are in the editor').toHaveCount(2, responseTimeout);
        await expect(mapNames.first(), 'A new upload takes the map name from its picture').toHaveValue(
            TestAdminTilesetUpload.MAP_NAME
        );
        await page.locator('.tilesets-container .tileset-map-config-toggle').first().dispatchEvent('click');
        await mapNames.first().fill(TestAdminTilesetUpload.SAVED_MAP_NAME);
        await mapTitles.first().fill(TestAdminTilesetUpload.SAVED_MAP_TITLE);
        await page.click('.save-session-btn');
        await page.click('.confirm-modal-ok');
        await expect(page.locator('.generate-status')).toHaveText('Session saved successfully', responseTimeout);
        await page.reload();
        await page.locator(
            '.generated-files-list [data-session-id="'+sessionId+'"] .generated-file-load-btn'
        ).click(responseTimeout);
        await page.click('.confirm-modal-ok');
        await expect(page.locator('.generate-status')).toHaveText('Session loaded successfully', responseTimeout);
        expect(
            await mapNames.evaluateAll(fields => fields.map(field => field.value)),
            'The loaded session shows the saved map name and the name of the picture nobody renamed'
        ).toEqual([TestAdminTilesetUpload.SAVED_MAP_NAME, TestAdminTilesetUpload.SECOND_MAP_NAME]);
        expect(
            await mapTitles.evaluateAll(fields => fields.map(field => field.value)),
            'The loaded session shows the saved map title and the title of the picture nobody renamed'
        ).toEqual([TestAdminTilesetUpload.SAVED_MAP_TITLE, TestAdminTilesetUpload.SECOND_MAP_NAME]);
        await TestAdminTilesetUpload.deleteSession(page, gameConfig, sessionId);
    }

    static run()
    {
        test.describe('Admin Tileset Upload', () => {
            test('tileset uploaded from the Tileset Analyzer is analyzed with the map tile size, saved and listed as a session', async ({ page, screenshots, gameConfig, longRun }) => {
                await TestAdminTilesetUpload.runUploadTest(page, screenshots, gameConfig, longRun);
            });
            test('loaded session shows the map name and title it was saved with', async ({ page, gameConfig, longRun }) => {
                await TestAdminTilesetUpload.runSavedMapNamesTest(page, gameConfig, longRun);
            });
        });
    }

}

TestAdminTilesetUpload.run();
