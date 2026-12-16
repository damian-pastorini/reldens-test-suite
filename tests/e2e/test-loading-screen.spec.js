/**
 *
 * Reldens - Test Loading Screen
 *
 * Tests the rooms loading screen (exclusive group, the client/ui/loading options overridden on the server and the maps
 * files held, so the loading can not end while it is checked): the canvas takes its final size from the first visible
 * frame, with the bar and the texts centered, and a window resize during the loading centers them again; the options
 * missing in the config use the default values; the bar colors and size and a background image that covers the game
 * behind the bar, loaded once and shown from the first frame of the next room; a background image that does not exist,
 * the loading screen turned off and the assets names turned off still start the game; and the texts come from the stored
 * snippets. Every case ends with the room started, no page error and no loading element or listener left.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { LocaleSteps } = require('./helpers/locale-steps');
const { LoadingScreenRecorder } = require('./helpers/loading-screen-recorder');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { TimeConstants } = require('./helpers/time-constants');
const { GameConst } = projectRequire('./lib/game/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestLoadingScreen
{

    static OPTIONS_PATH = 'client/ui/loading/';
    static NEW_OPTIONS = ['show', 'backgroundImage', 'barBackgroundColor', 'barColor', 'barHeight', 'barWidthPercent'];
    static WIDE_WINDOW = {width: 1856, height: 1290};
    static SMALL_WINDOW = {width: 800, height: 600};
    static DEFAULT_BAR = {widthPercent: 50, height: 50, color: 0xffffff, backgroundColor: 0x222222};
    static CUSTOM_BAR = {widthPercent: 70, height: 30, color: 0xd1a04a, backgroundColor: 0x1b1b1b};
    static BACKGROUND_IMAGE = '/assets/game-ui/background-pattern.png';
    static MISSING_IMAGE = '/assets/web/e2e-missing-loading-background.png';

    static async startLoading(context, loadingOptions = {})
    {
        test.setTimeout(TimeConstants.forLongRun(TimeConstants.GAME_START * 4, context.longRun));
        let loading = {pageErrors: [], requestedUrls: []};
        context.page.on('pageerror', (error) => loading.pageErrors.push(error.message));
        context.page.on('request', (request) => loading.requestedUrls.push(new URL(request.url()).pathname));
        await E2eSeedAndRestoreApi.overrideConfigs(
            context.gameConfig,
            context.e2eGroup,
            loadingOptions,
            TestLoadingScreen.OPTIONS_PATH
        );
        await LoadingScreenRecorder.start(context.page);
        loading.gate = await LoadingScreenRecorder.holdMaps(context.page);
        await Login.loginRootPlayer(context.page, context.gameConfig, context.longRun, '', true);
        return loading;
    }

    static async readLoadingAssets(page)
    {
        await expect.poll(
            async () => (await page.evaluate(LoadingScreenRecorder.READ_CURRENT)).progress,
            {message: 'The assets out of the held maps are loading', timeout: TimeConstants.SCENE_LOAD}
        ).toBeGreaterThan(0);
        return await page.evaluate(LoadingScreenRecorder.READ_CURRENT);
    }

    static expectPlacement(loadingScreen, barOptions, message)
    {
        expect(loadingScreen, message).toMatchObject(LoadingScreenRecorder.expectedPlacement(loadingScreen, barOptions));
        expect(loadingScreen.texts.percent, message).toBe(Math.floor(loadingScreen.progress * 100)+'%');
    }

    static expectBackground(loadingScreen, message)
    {
        expect(loadingScreen.background, message+': the background image is shown').toBeTruthy();
        expect(loadingScreen.background, message).toEqual(LoadingScreenRecorder.expectedBackground(loadingScreen));
    }

    static async finishLoading(page, loading, roomName)
    {
        loading.gate.isHeld = false;
        await LoadingScreenRecorder.waitForStartedRoom(page, roomName);
        expect(await page.evaluate(LoadingScreenRecorder.READ_CURRENT), 'The loading screen ended').toBe(false);
        expect(await LoadingScreenRecorder.readLeftovers(page), 'Nothing of the loading screen is left').toEqual(
            LoadingScreenRecorder.NO_LEFTOVERS
        );
        expect(loading.pageErrors, 'The room started without page errors').toEqual([]);
    }

    static async resizeLoading(page, windowSize)
    {
        await page.setViewportSize(windowSize);
        let expectedSize = await page.evaluate(LoadingScreenRecorder.READ_EXPECTED_GAME_SIZE);
        await expect.poll(
            async () => (await page.evaluate(LoadingScreenRecorder.READ_CURRENT)).gameSize,
            {message: 'The game takes the size of the new window', timeout: TimeConstants.UI_OPEN}
        ).toEqual(expectedSize);
        return await page.evaluate(LoadingScreenRecorder.READ_CURRENT);
    }

    static async runSizeTest(context)
    {
        await context.page.setViewportSize(TestLoadingScreen.WIDE_WINDOW);
        let loading = await TestLoadingScreen.startLoading(context);
        let currentScreen = await TestLoadingScreen.readLoadingAssets(context.page);
        let expectedSize = await context.page.evaluate(LoadingScreenRecorder.READ_EXPECTED_GAME_SIZE);
        expect(
            await context.page.evaluate(LoadingScreenRecorder.READ_GAME_SIZES),
            'The game never showed another size'
        ).toEqual([expectedSize.join('x')]);
        let firstFrame = (await context.page.evaluate(LoadingScreenRecorder.READ_FIRST_FRAMES)).shift();
        expect(firstFrame.gameSize, 'The loading screen starts with the game size').toEqual(expectedSize);
        TestLoadingScreen.expectPlacement(firstFrame, TestLoadingScreen.DEFAULT_BAR, 'The first frame is centered');
        TestLoadingScreen.expectPlacement(currentScreen, TestLoadingScreen.DEFAULT_BAR, 'The loading stays centered');
        expect(currentScreen.texts.title).toBe('Loading...');
        expect(currentScreen.texts.asset).toMatch(/^Loading \S+$/);
        expect(currentScreen.background, 'The sample config has no background image').toBe(false);
        TestLoadingScreen.expectPlacement(
            await TestLoadingScreen.resizeLoading(context.page, TestLoadingScreen.SMALL_WINDOW),
            TestLoadingScreen.DEFAULT_BAR,
            'The loading screen is centered again after the window resize'
        );
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
    }

    static async runMissingOptionsTest(context)
    {
        for(let optionName of TestLoadingScreen.NEW_OPTIONS){
            await E2eSeedAndRestoreApi.removeConfig(
                context.gameConfig,
                context.e2eGroup,
                TestLoadingScreen.OPTIONS_PATH+optionName
            );
        }
        let loading = await TestLoadingScreen.startLoading(context);
        let currentScreen = await TestLoadingScreen.readLoadingAssets(context.page);
        TestLoadingScreen.expectPlacement(currentScreen, TestLoadingScreen.DEFAULT_BAR, 'The default values are used');
        expect(currentScreen.background, 'There is no background image by default').toBe(false);
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
    }

    static async runBackgroundTest(context)
    {
        let loading = await TestLoadingScreen.startLoading(context, {
            backgroundImage: TestLoadingScreen.BACKGROUND_IMAGE,
            barColor: '#d1a04a',
            barBackgroundColor: '#1b1b1b',
            barHeight: TestLoadingScreen.CUSTOM_BAR.height,
            barWidthPercent: TestLoadingScreen.CUSTOM_BAR.widthPercent
        });
        await expect.poll(
            async () => Boolean((await context.page.evaluate(LoadingScreenRecorder.READ_CURRENT)).background),
            {message: 'The background image is shown while the maps load', timeout: TimeConstants.SCENE_LOAD}
        ).toBe(true);
        let currentScreen = await context.page.evaluate(LoadingScreenRecorder.READ_CURRENT);
        TestLoadingScreen.expectPlacement(currentScreen, TestLoadingScreen.CUSTOM_BAR, 'The bar uses its options');
        TestLoadingScreen.expectBackground(currentScreen, 'The image covers the game behind the bar');
        let resizedScreen = await TestLoadingScreen.resizeLoading(context.page, TestLoadingScreen.SMALL_WINDOW);
        TestLoadingScreen.expectPlacement(resizedScreen, TestLoadingScreen.CUSTOM_BAR, 'The bar follows the resize');
        TestLoadingScreen.expectBackground(resizedScreen, 'The image covers the resized game');
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
        loading.gate.isHeld = true;
        await Login.moveThroughChangePoint(
            context.page,
            context.gameConfig,
            Login.TOWN_ROOM_NAME,
            Login.FOREST_ROOM_NAME
        );
        await expect.poll(
            async () => (await context.page.evaluate(LoadingScreenRecorder.READ_FIRST_FRAMES)).map(
                screen => screen.preloaderKey
            ),
            {message: 'The next room shows its loading screen', timeout: TimeConstants.SCENE_LOAD}
        ).toEqual([
            GameConst.SCENE_PRELOADER+Login.TOWN_ROOM_NAME,
            GameConst.SCENE_PRELOADER+Login.FOREST_ROOM_NAME
        ]);
        let nextRoomScreen = (await context.page.evaluate(LoadingScreenRecorder.READ_FIRST_FRAMES)).pop();
        TestLoadingScreen.expectBackground(nextRoomScreen, 'The next room shows the image from its first frame');
        TestLoadingScreen.expectPlacement(nextRoomScreen, TestLoadingScreen.CUSTOM_BAR, 'The next room bar is centered');
        await TestLoadingScreen.finishLoading(context.page, loading, Login.FOREST_ROOM_NAME);
        expect(
            loading.requestedUrls.filter(requestedUrl => TestLoadingScreen.BACKGROUND_IMAGE === requestedUrl).length,
            'The image is requested once for both rooms'
        ).toBe(1);
    }

    static async runMissingImageTest(context)
    {
        let missingImageAnswer = context.page.waitForResponse(
            (response) => response.url().endsWith(TestLoadingScreen.MISSING_IMAGE),
            {timeout: TimeConstants.GAME_START}
        );
        let loading = await TestLoadingScreen.startLoading(
            context,
            {backgroundImage: TestLoadingScreen.MISSING_IMAGE}
        );
        await missingImageAnswer;
        let currentScreen = await TestLoadingScreen.readLoadingAssets(context.page);
        expect(currentScreen.background, 'An image that does not exist is not shown').toBe(false);
        TestLoadingScreen.expectPlacement(currentScreen, TestLoadingScreen.DEFAULT_BAR, 'The bar is shown without it');
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
    }

    static async runDisabledLoadingTest(context)
    {
        let loading = await TestLoadingScreen.startLoading(
            context,
            {show: false, backgroundImage: TestLoadingScreen.BACKGROUND_IMAGE}
        );
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
        expect(
            await context.page.evaluate(LoadingScreenRecorder.READ_FIRST_FRAMES),
            'No loading screen was shown'
        ).toEqual([]);
        expect(loading.requestedUrls, 'The background image is not requested').not.toContain(
            TestLoadingScreen.BACKGROUND_IMAGE
        );
    }

    static async runHiddenAssetsTest(context)
    {
        let loading = await TestLoadingScreen.startLoading(context, {showAssets: false});
        let currentScreen = await TestLoadingScreen.readLoadingAssets(context.page);
        expect(currentScreen.texts.asset, 'The assets names are not shown').toBe('');
        expect(currentScreen.texts.title, 'The title is still shown').toBe('Loading...');
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
    }

    static async runSnippetsTest(context)
    {
        await LocaleSteps.seedSnippets(
            context.gameConfig,
            context.e2eGroup,
            await E2eSeedAndRestoreApi.fetchRowId(context.gameConfig, 'locale', {locale: LocaleSteps.DEFAULT_LOCALE}),
            {'game.loading.title': 'Entering the world', 'game.loading.asset': 'Reading %assetKey'}
        );
        let loading = await TestLoadingScreen.startLoading(context);
        let currentScreen = await TestLoadingScreen.readLoadingAssets(context.page);
        expect(currentScreen.texts.title, 'The title is the stored snippet').toBe('Entering the world');
        expect(currentScreen.texts.asset, 'The asset text is the stored snippet').toMatch(/^Reading \S+$/);
        await TestLoadingScreen.finishLoading(context.page, loading, Login.TOWN_ROOM_NAME);
    }

    static run()
    {
        test.describe('Loading Screen', () => {
            test('the loading screen takes the game size from its first frame and follows a window resize', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runSizeTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the loading screen uses the default values when its options are not in the config', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runMissingOptionsTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the loading background image covers the game behind the configured bar in every room', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runBackgroundTest({page, gameConfig, e2eGroup, longRun});
            });
            test('a loading background image that does not exist never blocks the game start', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runMissingImageTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the game starts with the loading screen turned off', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runDisabledLoadingTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the loading screen hides the assets names when they are turned off', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runHiddenAssetsTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the loading screen texts are the stored snippets', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestLoadingScreen.runSnippetsTest({page, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestLoadingScreen.run();
