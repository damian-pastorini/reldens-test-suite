/**
 *
 * Reldens - Loading Screen Recorder
 *
 * Records the rooms loading screen of a client page frame by frame: an init script keeps every different canvas size the
 * page showed since the game container is visible and the first frame of the loading screen of each room, and reads the
 * current one (the drawn bar from the graphics commands, the texts, and the background image). The maps files requests
 * are held until the gate is released, so a spec reads a loading that can not end before. The expected placement of the
 * loading screen is calculated from its game size and the bar options, and the leftovers are the loading elements and
 * listeners still alive after the room started.
 *
 */

const { projectRequire } = require('../../project-require');
const { expect } = require('@playwright/test');
const { TimeConstants } = require('./time-constants');
const { GameConst } = projectRequire('./lib/game/constants');

class LoadingScreenRecorder
{

    static MAPS_ROUTE = '**/assets/maps/**';
    static PERCENT_TEXT_OFFSET = 5;
    static NO_LEFTOVERS = {elements: 0, resizeListeners: 0, progressListeners: 0};
    static READ_CURRENT = () => window.e2eReadLoadingScreen();
    static READ_FIRST_FRAMES = () => window.e2eLoadingScreens;
    static READ_GAME_SIZES = () => window.e2eGameSizes;
    static READ_EXPECTED_GAME_SIZE = () => ['width', 'height'].map((side) => Math.min(
        document.querySelector('#reldens').getBoundingClientRect()[side],
        window.reldens.config.client.gameEngine.scale.max[side]
    ));

    static async start(page)
    {
        await page.addInitScript(() => {
            window.e2eReadLoadingBackground = (scene) => {
                if(!scene.loadingBackground){
                    return false;
                }
                return {
                    imageSize: [scene.loadingBackground.width, scene.loadingBackground.height],
                    shownSize: [scene.loadingBackground.displayWidth, scene.loadingBackground.displayHeight],
                    position: [scene.loadingBackground.x, scene.loadingBackground.y],
                    isBehind: scene.children.list.every(
                        child => child === scene.loadingBackground || child.depth > scene.loadingBackground.depth
                    )
                };
            };
            window.e2eReadLoadingScreen = () => {
                let scene = (window.reldens?.gameEngine?.scene?.scenes || []).find(
                    gameScene => gameScene.loadingText?.active
                );
                if(!scene){
                    return false;
                }
                return {
                    preloaderKey: scene.sys.settings.key,
                    gameSize: [scene.scale.width, scene.scale.height],
                    progress: scene.load.progress,
                    barColors: [scene.progressBar.commandBuffer[1], scene.progressBar.commandBuffer[9]],
                    barBackground: scene.progressBar.commandBuffer.slice(4, 8),
                    bar: scene.progressBar.commandBuffer.slice(12, 16),
                    texts: {title: scene.loadingText.text, percent: scene.percentText.text, asset: scene.assetText.text},
                    title: [scene.loadingText.x, scene.loadingText.y],
                    percent: [scene.percentText.x, scene.percentText.y],
                    asset: [scene.assetText.x, scene.assetText.y],
                    background: window.e2eReadLoadingBackground(scene)
                };
            };
        });
        await page.addInitScript((containerSelector) => {
            window.e2eGameSizes = [];
            window.e2eLoadingScreens = [];
            let recordFrame = () => {
                requestAnimationFrame(recordFrame);
                let canvas = window.reldens?.gameEngine?.canvas;
                if(!canvas || document.querySelector(containerSelector).classList.contains('hidden')){
                    return;
                }
                let gameSize = canvas.width+'x'+canvas.height;
                if(!window.e2eGameSizes.includes(gameSize)){
                    window.e2eGameSizes.push(gameSize);
                }
                let loadingScreen = window.e2eReadLoadingScreen();
                if(
                    loadingScreen
                    && !window.e2eLoadingScreens.find(screen => screen.preloaderKey === loadingScreen.preloaderKey)
                ){
                    window.e2eLoadingScreens.push(loadingScreen);
                }
            };
            requestAnimationFrame(recordFrame);
        }, GameConst.SELECTORS.GAME_CONTAINER);
    }

    static async holdMaps(page)
    {
        let gate = {isHeld: true};
        await page.route(LoadingScreenRecorder.MAPS_ROUTE, async (route) => {
            await expect.poll(() => gate.isHeld, {timeout: TimeConstants.GAME_START}).toBe(false);
            await route.continue();
        });
        return gate;
    }

    static expectedPlacement(loadingScreen, barOptions)
    {
        let centerX = loadingScreen.gameSize[0] / 2;
        let centerY = loadingScreen.gameSize[1] / 2;
        let barWidth = loadingScreen.gameSize[0] * barOptions.widthPercent / 100;
        let placement = {
            title: [centerX, centerY - barOptions.height],
            percent: [centerX, centerY - LoadingScreenRecorder.PERCENT_TEXT_OFFSET],
            asset: [centerX, centerY + barOptions.height],
            barColors: [barOptions.backgroundColor, barOptions.color]
        };
        placement.barBackground = [centerX - barWidth / 2, centerY - barOptions.height / 2, barWidth, barOptions.height];
        placement.bar = [...placement.barBackground];
        placement.bar[2] = loadingScreen.progress * barWidth;
        return placement;
    }

    static expectedBackground(loadingScreen)
    {
        let expectedBackground = Object.assign({}, loadingScreen.background, {
            position: loadingScreen.gameSize.map(side => side / 2),
            isBehind: true
        });
        let coverScale = Math.max(
            ...loadingScreen.gameSize.map((side, index) => side / loadingScreen.background.imageSize[index])
        );
        expectedBackground.shownSize = loadingScreen.background.imageSize.map(side => side * coverScale);
        return expectedBackground;
    }

    static async waitForStartedRoom(page, roomName)
    {
        await page.waitForFunction(
            (startedRoomName) => startedRoomName === window.reldens.getActiveScene()?.key
                && Boolean(window.reldens.getActiveScene().player)
                && Boolean(window.reldens.gameEngine.uiScene?.sys?.isActive())
                && !window.reldens.isChangingScene,
            roomName,
            {timeout: TimeConstants.GAME_START}
        );
    }

    static async readLeftovers(page)
    {
        return await page.evaluate((backgroundKey) => {
            let leftovers = {elements: 0, resizeListeners: 0, progressListeners: 0};
            for(let scene of window.reldens.gameEngine.scene.scenes.filter(scene => scene.fitLoadingToScreen)){
                leftovers.elements += [
                    scene.progressBar,
                    scene.loadingText,
                    scene.percentText,
                    scene.assetText,
                    ...scene.children.list.filter(child => backgroundKey === child.texture?.key)
                ].filter(element => element?.active).length;
                leftovers.resizeListeners += scene.scale.listeners('resize').filter(
                    listener => listener === scene.fitLoadingToScreen
                ).length;
                leftovers.progressListeners += scene.load.listenerCount('progress')
                    + scene.load.listenerCount('fileprogress');
            }
            return leftovers;
        }, GameConst.LOADING_BACKGROUND);
    }

}

module.exports.LoadingScreenRecorder = LoadingScreenRecorder;
