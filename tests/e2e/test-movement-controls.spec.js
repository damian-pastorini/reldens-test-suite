/**
 *
 * Reldens - Test Movement Controls
 *
 * Tests the on-screen controls of the game page (world group, the town moving objects paused, the player placed on the
 * town return point before every button and the movement messages recorded on the server; the sample opacityEffect and
 * disableContextMenu are on, and the joystick controller registered by default sends a stop on every document mouse
 * release, but on a touch end only for its own finger): every arrow button pressed walks the player on its axis and
 * sign with one direction message, gets the opacity class while pressed and its release stops the player, the same with
 * a touch held on every button from a page with touch support (the touch start and end sent with the Chromium input
 * domain, Playwright only taps), and with a touch the browser cancels instead of ending it (the joystick touch drag
 * too); the joystick dragged by a touch keeps walking when a second finger taps the minimap button or the joystick thumb
 * itself and lifts (that second touch is dispatched in the page, the Chromium input domain cannot lift one of two
 * fingers);
 * the mouse leaving a pressed button stops the player while the mouse is still down; the mouse passing over and out of
 * a button that was never pressed sends no stop, so a player walking with a held arrow key keeps walking; with both
 * joystick options off the plain arrow buttons walk and their release stops; a right click
 * on the canvas prevents the browser menu; and on a page narrower than the
 * joystick media width (resized after the login, the joystick scrolled into view) the joystick replaces the arrow
 * buttons and its thumb drag walks right, adds the down axis on a diagonal, stops inside the threshold, walks up and
 * stops on the release, and a drag from one direction straight to another stops the first one and walks only the new one.
 * The window losing the focus (its mouse release never reaches the page) while an arrow button is pressed stops the
 * player and takes the opacity class away, and while the joystick is dragged stops the player and releases the thumb,
 * so the mouse moved later drags nothing.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { Login } = require('./helpers/login');
const { MovementScenario } = require('./helpers/movement-scenario');
const { InitialClientConfig } = require('./helpers/initial-client-config');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { TimeConstants } = require('./helpers/time-constants');
const { Selectors } = require('./selectors');
const { GameConst } = projectRequire('./lib/game/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestMovementControls
{

    static BUTTONS = [
        {dir: GameConst.UP, axis: 'y', sign: -1},
        {dir: GameConst.DOWN, axis: 'y', sign: 1},
        {dir: GameConst.LEFT, axis: 'x', sign: -1},
        {dir: GameConst.RIGHT, axis: 'x', sign: 1}
    ];
    static STOP_MESSAGE = {dir: '', act: GameConst.STOP};
    static OPACITY_CLASS = /button-opacity-off/;
    static HOLD_MS = 600;
    static RIGHT_KEY = 'ArrowRight';
    static CANVAS_CLICK_OFFSET = 100;
    static LOW_RESOLUTION = {width: 700, height: 900};
    static JOYSTICK_DRAG = 40;
    static JOYSTICK_INSIDE_THRESHOLD = 5;
    static JOYSTICK_RIGHT = {offset: {x: TestMovementControls.JOYSTICK_DRAG, y: 0}, signs: [1, 0], message: 'The right drag'};
    static JOYSTICK_UP = {offset: {x: 0, y: -TestMovementControls.JOYSTICK_DRAG}, signs: [0, -1], message: 'Only up walks'};
    static JOYSTICK_DIAGONAL = {offset: {x: TestMovementControls.JOYSTICK_DRAG, y: TestMovementControls.JOYSTICK_DRAG}, signs: [1, 1], message: 'The diagonal'};
    static JOYSTICK_INSIDE = {offset: {x: TestMovementControls.JOYSTICK_INSIDE_THRESHOLD, y: TestMovementControls.JOYSTICK_INSIDE_THRESHOLD}, signs: [0, 0], message: 'Inside stops'};
    static CONTROLS_PATH = 'client/ui/controls';
    static TAP_SECOND_FINGER = (button, joystickFinger) => {
        let buttonBox = button.getBoundingClientRect();
        let heldTouch = new Touch({
            identifier: joystickFinger.id,
            target: document.querySelector('#joystick-thumb'),
            clientX: joystickFinger.x,
            clientY: joystickFinger.y
        });
        let secondTouch = new Touch({
            identifier: joystickFinger.id + 1,
            target: button,
            clientX: buttonBox.x + buttonBox.width / 2,
            clientY: buttonBox.y + buttonBox.height / 2
        });
        let touchProps = {bubbles: true, cancelable: true, changedTouches: [secondTouch]};
        button.dispatchEvent(new TouchEvent('touchstart', Object.assign({touches: [heldTouch, secondTouch]}, touchProps)));
        button.dispatchEvent(new TouchEvent('touchend', Object.assign({touches: [heldTouch]}, touchProps)));
    };
    static MOUSE_INPUT = (page) => ({
        aim: async (button) => button.hover(),
        press: async () => page.mouse.down(),
        release: async () => page.mouse.up()
    });

    static async createTouchInput(page)
    {
        let cdpSession = await page.context().newCDPSession(page);
        let touchInput = {aim: async () => true};
        touchInput.touch = async (type, touchPoints = []) => cdpSession.send(
            'Input.dispatchTouchEvent',
            {type, touchPoints}
        );
        touchInput.press = async (button) => [await button.boundingBox()].map(
            (box) => touchInput.touch('touchStart', [{x: box.x + box.width / 2, y: box.y + box.height / 2}])
        ).pop();
        touchInput.release = async () => touchInput.touch('touchEnd');
        touchInput.cancel = async () => touchInput.touch('touchCancel');
        return touchInput;
    }

    static async pressButton(context, walkContext, buttonCase, input)
    {
        await MovementScenario.placePlayerOnReturnPoint(context.page, walkContext);
        let start = await walkContext.fetchPlayer();
        let button = context.page.locator('#'+buttonCase.dir);
        await input.aim(button);
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await input.press(button);
        await expect.poll(
            async () => Math.sign((await walkContext.fetchPlayer())[buttonCase.axis] - start[buttonCase.axis]),
            {message: 'The pressed '+buttonCase.dir+' button walks on its axis and sign', timeout: TimeConstants.SERVER_RESPONSE}
        ).toBe(buttonCase.sign);
        await expect(button, 'The pressed button gets the opacity class').toHaveClass(TestMovementControls.OPACITY_CLASS);
        return button;
    }

    static async runButtonsTest(context, input, releaseStops, message)
    {
        let walkContext = await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME);
        for(let buttonCase of TestMovementControls.BUTTONS){
            let button = await TestMovementControls.pressButton(context, walkContext, buttonCase, input);
            await context.page.waitForTimeout(TestMovementControls.HOLD_MS);
            await input.release();
            await MovementScenario.expectStillWithMessages(
                walkContext,
                [{dir: buttonCase.dir, act: ''}, ...releaseStops],
                'The '+buttonCase.dir+' button sends its direction once, '+message
            );
            await expect(button, 'The released button loses the opacity class').not.toHaveClass(
                TestMovementControls.OPACITY_CLASS
            );
        }
    }

    static async pressRightButtonWithMouse(context)
    {
        let walkContext = await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME);
        let buttonCase = TestMovementControls.BUTTONS[3];
        let pressed = {walkContext, buttonCase};
        pressed.button = await TestMovementControls.pressButton(
            context,
            walkContext,
            buttonCase,
            TestMovementControls.MOUSE_INPUT(context.page)
        );
        return pressed;
    }

    static async runMouseOutTest(context)
    {
        let { walkContext, buttonCase, button } = await TestMovementControls.pressRightButtonWithMouse(context);
        await context.page.mouse.move(0, 0);
        await MovementScenario.expectStillWithMessages(
            walkContext,
            [{dir: buttonCase.dir, act: ''}, TestMovementControls.STOP_MESSAGE],
            'The mouse leaving the pressed button sends the stop while the mouse is still down'
        );
        await expect(button, 'The left button loses the opacity class').not.toHaveClass(
            TestMovementControls.OPACITY_CLASS
        );
        await context.page.mouse.up();
    }

    static async blurWindow(page)
    {
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    }

    static async runWindowBlurButtonTest(context)
    {
        let { walkContext, buttonCase, button } = await TestMovementControls.pressRightButtonWithMouse(context);
        await TestMovementControls.blurWindow(context.page);
        await MovementScenario.expectStillWithMessages(
            walkContext,
            [{dir: buttonCase.dir, act: ''}, TestMovementControls.STOP_MESSAGE],
            'The window losing the focus while the arrow button is pressed sends the stop that stands the player still'
        );
        await expect(button, 'The button released by the window blur loses the opacity class').not.toHaveClass(
            TestMovementControls.OPACITY_CLASS
        );
        await context.page.mouse.up();
    }

    static async runWindowBlurJoystickTest(context)
    {
        let walkContext = await TestMovementControls.enterLowResolution(context);
        let drag = TestMovementControls.JOYSTICK_RIGHT;
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.mouse.move(walkContext.joystickCenter.x, walkContext.joystickCenter.y);
        await context.page.mouse.down();
        await TestMovementControls.dragJoystick(context, walkContext, drag.offset, drag.signs, drag.message);
        await TestMovementControls.blurWindow(context.page);
        let expectedMessages = [{dir: GameConst.RIGHT, act: ''}, TestMovementControls.STOP_MESSAGE];
        await MovementScenario.expectStillWithMessages(
            walkContext,
            expectedMessages,
            'The window losing the focus while the joystick is dragged sends the stop that stands the player still'
        );
        await TestMovementControls.dragJoystick(
            context,
            walkContext,
            TestMovementControls.JOYSTICK_UP.offset,
            [0, 0],
            'The mouse moved after the window blur drags nothing'
        );
        await context.page.waitForTimeout(TestMovementControls.HOLD_MS);
        expect(
            await GameplayE2eStateApi.fetchMovementMessages(context.gameConfig, walkContext.playerName),
            'The joystick released by the window blur sends no direction'
        ).toEqual(expectedMessages);
        await context.page.mouse.up();
    }

    static async runJoystickTouchCancelTest(context)
    {
        let walkContext = await TestMovementControls.enterLowResolution(context);
        let touchInput = await TestMovementControls.createTouchInput(context.page);
        let center = walkContext.joystickCenter;
        let drag = TestMovementControls.JOYSTICK_RIGHT;
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await touchInput.touch('touchStart', [center]);
        await touchInput.touch('touchMove', [{x: center.x + drag.offset.x, y: center.y + drag.offset.y}]);
        await expect.poll(
            async () => MovementScenario.fetchVelocitySigns(walkContext),
            {message: 'The right touch drag walks right', timeout: TimeConstants.SERVER_RESPONSE}
        ).toEqual(drag.signs);
        await touchInput.cancel();
        await MovementScenario.expectStillWithMessages(
            walkContext,
            [{dir: GameConst.RIGHT, act: ''}, TestMovementControls.STOP_MESSAGE],
            'The cancelled touch of the joystick sends the stop that stands the player still'
        );
    }

    static async runJoystickSecondTouchTest(context, secondFingerSelector)
    {
        let walkContext = await TestMovementControls.enterLowResolution(context);
        let touchInput = await TestMovementControls.createTouchInput(context.page);
        let center = walkContext.joystickCenter;
        let drag = TestMovementControls.JOYSTICK_RIGHT;
        let joystickFinger = {x: center.x + drag.offset.x, y: center.y + drag.offset.y, id: 0};
        let otherButton = context.page.locator(secondFingerSelector);
        await expect(otherButton, 'The '+secondFingerSelector+' is on the screen for the second finger').toBeInViewport();
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await touchInput.touch('touchStart', [{x: center.x, y: center.y, id: 0}]);
        await touchInput.touch('touchMove', [joystickFinger]);
        await expect.poll(
            async () => MovementScenario.fetchVelocitySigns(walkContext),
            {message: 'The right touch drag walks right', timeout: TimeConstants.SERVER_RESPONSE}
        ).toEqual(drag.signs);
        await otherButton.evaluate(TestMovementControls.TAP_SECOND_FINGER, joystickFinger);
        await context.page.waitForTimeout(TestMovementControls.HOLD_MS);
        expect(
            [
                await GameplayE2eStateApi.fetchMovementMessages(context.gameConfig, walkContext.playerName),
                await MovementScenario.fetchVelocitySigns(walkContext)
            ],
            'The second finger lifted from the '+secondFingerSelector+' keeps the joystick finger walking right'
        ).toEqual([[{dir: GameConst.RIGHT, act: ''}], drag.signs]);
        await touchInput.release();
        await MovementScenario.expectStillWithMessages(
            walkContext,
            [{dir: GameConst.RIGHT, act: ''}, TestMovementControls.STOP_MESSAGE],
            'The joystick finger lifted stops the player'
        );
    }

    static async runKeyHeldOverButtonTest(context)
    {
        let walkContext = await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME);
        await MovementScenario.placePlayerOnReturnPoint(context.page, walkContext);
        let start = await walkContext.fetchPlayer();
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.keyboard.down(TestMovementControls.RIGHT_KEY);
        await expect.poll(
            async () => Math.sign((await walkContext.fetchPlayer()).x - start.x),
            {message: 'The held right arrow key walks right', timeout: TimeConstants.SERVER_RESPONSE}
        ).toBe(1);
        await context.page.locator('#'+GameConst.UP).hover();
        await context.page.mouse.move(0, 0);
        await context.page.waitForTimeout(TestMovementControls.HOLD_MS);
        let messages = await GameplayE2eStateApi.fetchMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.keyboard.up(TestMovementControls.RIGHT_KEY);
        expect(messages, 'The mouse passing over a button that was never pressed sends no stop').toEqual([
            {dir: GameConst.RIGHT, act: ''}
        ]);
    }

    static async runContextMenuTest(context)
    {
        await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME);
        await context.page.evaluate(() => {
            window.e2eContextMenus = [];
            window.e2eContextMenuBubbled = false;
            window.addEventListener('contextmenu', (event) => window.e2eContextMenus.push(event), true);
            window.addEventListener('contextmenu', () => {
                window.e2eContextMenuBubbled = true;
            });
        });
        let canvasBox = await context.page.locator(Selectors.canvas).boundingBox();
        await context.page.mouse.click(
            canvasBox.x + canvasBox.width / 2 + TestMovementControls.CANVAS_CLICK_OFFSET,
            canvasBox.y + canvasBox.height / 2,
            {button: 'right'}
        );
        expect(await context.page.evaluate(() => [
            window.e2eContextMenus.map((event) => event.defaultPrevented),
            window.e2eContextMenuBubbled
        ]), 'The right click menu is prevented and stopped on the page').toEqual([[true], false]);
    }

    static async enterLowResolution(context)
    {
        let walkContext = await MovementScenario.enterReadyRoom(context, Login.TOWN_ROOM_NAME);
        await context.page.setViewportSize(TestMovementControls.LOW_RESOLUTION);
        await expect(context.page.locator('#joystick'), 'The low resolution shows the joystick').toBeVisible();
        await MovementScenario.placePlayerOnReturnPoint(context.page, walkContext);
        await context.page.locator('#joystick').scrollIntoViewIfNeeded();
        let joystickBox = await context.page.locator('#joystick').boundingBox();
        walkContext.joystickCenter = {x: joystickBox.x + joystickBox.width / 2, y: joystickBox.y + joystickBox.height / 2};
        return walkContext;
    }

    static async dragJoystick(context, walkContext, offset, expectedSigns, message)
    {
        await context.page.mouse.move(walkContext.joystickCenter.x + offset.x, walkContext.joystickCenter.y + offset.y);
        await expect.poll(
            async () => MovementScenario.fetchVelocitySigns(walkContext),
            {message, timeout: TimeConstants.SERVER_RESPONSE}
        ).toEqual(expectedSigns);
    }

    static async enterTownWithControls(context, controlsOptions)
    {
        await InitialClientConfig.overrideBeforeEngine(context.page, TestMovementControls.CONTROLS_PATH, controlsOptions);
        let walkContext = await MovementScenario.enterReadyRoom(
            Object.assign({skipUiSelectors: false === controlsOptions.enabled}, context),
            Login.TOWN_ROOM_NAME
        );
        await MovementScenario.placePlayerOnReturnPoint(context.page, walkContext);
        return walkContext;
    }

    static async pressUpButton(context, walkContext, expectedMessages, message)
    {
        await context.page.locator('#'+GameConst.UP).hover();
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.mouse.down();
        await context.page.waitForTimeout(TestMovementControls.HOLD_MS);
        await context.page.mouse.up();
        await MovementScenario.expectStillWithMessages(walkContext, expectedMessages, message);
    }

    static async runArrowsWithOptionsTest(context, controlsOptions, expectedClasses, expectedMessages, message)
    {
        let walkContext = await TestMovementControls.enterTownWithControls(context, controlsOptions);
        let boxClasses = (await context.page.locator('.ui-box-controls-main-container').getAttribute('class')).split(' ');
        expect(
            Object.fromEntries(Object.keys(expectedClasses).map(boxClass => [boxClass, boxClasses.includes(boxClass)])),
            'The controls box classes'
        ).toEqual(expectedClasses);
        await TestMovementControls.pressUpButton(context, walkContext, expectedMessages, message);
    }

    static async runControlsOffTest(context)
    {
        let walkContext = await TestMovementControls.enterTownWithControls(context, {enabled: false});
        await expect(context.page.locator('#'+GameConst.UP), 'The controls off show no arrow buttons').toHaveCount(0);
        await expect(context.page.locator('#joystick'), 'The controls off show no joystick').toHaveCount(0);
        let start = await walkContext.fetchPlayer();
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.keyboard.down('ArrowUp');
        await expect.poll(
            async () => start.y - (await walkContext.fetchPlayer()).y,
            {message: 'The up key still walks the player', timeout: TimeConstants.SERVER_RESPONSE}
        ).toBeGreaterThan(0);
        await context.page.keyboard.up('ArrowUp');
        await MovementScenario.expectStillWithMessages(
            walkContext,
            [{dir: GameConst.UP, act: ''}, TestMovementControls.STOP_MESSAGE],
            'The up key sends its direction once and its release the stop'
        );
    }

    static async runLowResolutionTest(context)
    {
        await TestMovementControls.enterLowResolution(context);
        await expect(context.page.locator('.arrows-container'), 'The arrow buttons are hidden').toBeHidden();
    }

    static async runJoystickDrags(context, drags, expectedMessages, message)
    {
        let walkContext = await TestMovementControls.enterLowResolution(context);
        await GameplayE2eStateApi.recordMovementMessages(context.gameConfig, walkContext.playerName);
        await context.page.mouse.move(walkContext.joystickCenter.x, walkContext.joystickCenter.y);
        await context.page.mouse.down();
        for(let drag of drags){
            await TestMovementControls.dragJoystick(context, walkContext, drag.offset, drag.signs, drag.message);
        }
        await context.page.mouse.up();
        await MovementScenario.expectStillWithMessages(walkContext, expectedMessages, message);
    }

    static defineJoystickTouchTests()
    {
        test('the joystick dragged by a touch stops the player when the touch is cancelled', async ({ page, gameConfig, e2eGroup, longRun }) => {
            let touchPage = (await Login.openClientPage(page, gameConfig, {hasTouch: true})).clientPage;
            await TestMovementControls.runJoystickTouchCancelTest({page: touchPage, gameConfig, e2eGroup, longRun});
        });
        for(let secondFingerSelector of [Selectors.hud.minimapOpen, '#joystick-thumb']){
            test('the joystick held by a touch keeps walking when a second finger taps the '+secondFingerSelector, async ({ page, gameConfig, e2eGroup, longRun }) => {
                let touchPage = (await Login.openClientPage(page, gameConfig, {hasTouch: true})).clientPage;
                await TestMovementControls.runJoystickSecondTouchTest(
                    {page: touchPage, gameConfig, e2eGroup, longRun},
                    secondFingerSelector
                );
            });
        }
    }

    static run()
    {
        test.describe('Movement Controls', () => {
            test('the joystick dragged from one direction straight to another walks only the new one', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runJoystickDrags(
                    {page, gameConfig, e2eGroup, longRun},
                    [TestMovementControls.JOYSTICK_RIGHT, TestMovementControls.JOYSTICK_UP],
                    [{dir: GameConst.RIGHT, act: ''}, TestMovementControls.STOP_MESSAGE, {dir: GameConst.UP, act: ''}, TestMovementControls.STOP_MESSAGE],
                    'The joystick stops the right direction before it sends the up one'
                );
            });
            test('the low resolution shows the joystick instead of the arrow buttons', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runLowResolutionTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the joystick drag walks every axis, stops inside the threshold and on the release', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runJoystickDrags(
                    {page, gameConfig, e2eGroup, longRun},
                    [
                        TestMovementControls.JOYSTICK_RIGHT,
                        TestMovementControls.JOYSTICK_DIAGONAL,
                        TestMovementControls.JOYSTICK_INSIDE,
                        TestMovementControls.JOYSTICK_UP
                    ],
                    [
                        {dir: GameConst.RIGHT, act: ''},
                        {dir: GameConst.DOWN, act: ''},
                        TestMovementControls.STOP_MESSAGE,
                        {dir: GameConst.UP, act: ''},
                        TestMovementControls.STOP_MESSAGE
                    ],
                    'The joystick sends every new direction once, the threshold stop and the release stop'
                );
            });
            test('every on-screen arrow button walks while pressed and its release stops the player', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runButtonsTest(
                    {page, gameConfig, e2eGroup, longRun},
                    TestMovementControls.MOUSE_INPUT(page),
                    [TestMovementControls.STOP_MESSAGE, TestMovementControls.STOP_MESSAGE],
                    'the button and the page mouse release send the stop'
                );
            });
            test('every on-screen arrow button held by a touch walks and its touch end stops the player', async ({ page, gameConfig, e2eGroup, longRun }) => {
                let touchPage = (await Login.openClientPage(page, gameConfig, {hasTouch: true})).clientPage;
                await TestMovementControls.runButtonsTest(
                    {page: touchPage, gameConfig, e2eGroup, longRun},
                    await TestMovementControls.createTouchInput(touchPage),
                    [TestMovementControls.STOP_MESSAGE],
                    'only the button touch end sends the stop (the joystick follows only its own finger)'
                );
            });
            test('every on-screen arrow button held by a touch walks and its cancelled touch stops the player', async ({ page, gameConfig, e2eGroup, longRun }) => {
                let touchPage = (await Login.openClientPage(page, gameConfig, {hasTouch: true})).clientPage;
                let touchInput = await TestMovementControls.createTouchInput(touchPage);
                await TestMovementControls.runButtonsTest(
                    {page: touchPage, gameConfig, e2eGroup, longRun},
                    Object.assign(touchInput, {release: touchInput.cancel}),
                    [TestMovementControls.STOP_MESSAGE],
                    'only the button cancelled touch sends the stop (the joystick follows only its own finger)'
                );
            });
            TestMovementControls.defineJoystickTouchTests();
            test('the mouse leaving a pressed arrow button stops the player', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runMouseOutTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the window losing the focus while an arrow button is pressed stops the player and releases the button', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runWindowBlurButtonTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the window losing the focus while the joystick is dragged stops the player and releases the thumb', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runWindowBlurJoystickTest({page, gameConfig, e2eGroup, longRun});
            });
            test('the mouse passing over an arrow button never pressed keeps the held key walking', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runKeyHeldOverButtonTest({page, gameConfig, e2eGroup, longRun});
            });
            test('a right click on the canvas opens no browser menu', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runContextMenuTest({page, gameConfig, e2eGroup, longRun});
            });
            test('with only the low resolutions joystick on the arrows walk and the box gets the joystick classes', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runArrowsWithOptionsTest(
                    {page, gameConfig, e2eGroup, longRun},
                    {useJoystick: false, useJoystickOnLowResolutions: true},
                    {'ui-box-joystick': true, 'joystick-small-resolutions-only': true},
                    [{dir: GameConst.UP, act: ''}, TestMovementControls.STOP_MESSAGE, TestMovementControls.STOP_MESSAGE],
                    'The registered up button walks, the button and the joystick release send the stop'
                );
            });
            test('with both joystick options off the plain arrows walk', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runArrowsWithOptionsTest(
                    {page, gameConfig, e2eGroup, longRun},
                    {useJoystick: false, useJoystickOnLowResolutions: false},
                    {'ui-box-joystick': false, 'joystick-small-resolutions-only': false},
                    [{dir: GameConst.UP, act: ''}, TestMovementControls.STOP_MESSAGE],
                    'The plain up button walks and its release sends the stop'
                );
            });
            test('the controls off show no controls and the keyboard still walks the player', async ({ page, gameConfig, e2eGroup, longRun }) => {
                await TestMovementControls.runControlsOffTest({page, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestMovementControls.run();
