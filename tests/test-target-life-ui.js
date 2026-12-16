/**
 *
 * Reldens - Test Target Life Ui
 *
 * Tests the targeted enemy life line of the target box (TargetLifeUi) with a life bars stub: the template is loaded
 * only when the enemies life bars are shown, the line is rendered from the theme template with the current and total
 * life of the targeted enemy, every render removes the previous line first, and nothing is rendered for a player
 * target, the enemies life bars off, an enemy without life data, a missing template or an enemy whose bar can not be
 * drawn (dead, disabled or missing); a life update re-renders the line only for the current target.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { TargetLifeUi } = projectRequire('./lib/users/client/target-life-ui');
const { UsersConst } = projectRequire('./lib/users/constants');
const { ObjectsConst } = projectRequire('./lib/objects/constants');
const { GameConst } = projectRequire('./lib/game/constants');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { render } = projectRequire('mustache');

class TestTargetLifeUi extends BaseTest
{

    loadTemplate()
    {
        return FileHandler.readFile(
            FileHandler.joinPaths(process.cwd(), 'theme', 'default', 'assets', 'html', 'ui-target-life.html')
        );
    }

    renderLife(currentValue, totalValue)
    {
        let lifeHtml = render(this.loadTemplate(), {currentValue, totalValue});
        this.assert.ok(lifeHtml.includes(currentValue+' / '+totalValue), 'The template shows current / total');
        return lifeHtml;
    }

    createLifeBarUi(currentTarget)
    {
        let lifeBarUi = {
            barConfig: {showEnemies: true, showOnClick: true},
            lifeDataByKey: {'enemy-1': {hpValue: 12, hpTotal: 30}, 'enemy-2': {hpValue: 7, hpTotal: 9}},
            objects: {'enemy-1': {inState: GameConst.STATUS.ACTIVE}, 'enemy-2': {inState: GameConst.STATUS.ACTIVE}},
            templates: {[UsersConst.TARGET_LIFE.TEMPLATE_KEY]: this.loadTemplate()},
            player: {currentTarget},
            removed: [],
            appended: []
        };
        lifeBarUi.gameManager = {
            gameDom: {
                removeElement: (selector) => lifeBarUi.removed.push(selector),
                appendToElement: (selector, html) => lifeBarUi.appended.push({selector, html})
            },
            gameEngine: {
                uiScene: {cache: {html: {get: (templateKey) => lifeBarUi.templates[templateKey]}}},
                parseTemplate: (template, view) => render(template, view)
            },
            getCurrentPlayer: () => lifeBarUi.player
        };
        lifeBarUi.getObjectByKey = (objectKey) => lifeBarUi.objects[objectKey] || false;
        lifeBarUi.getCurrentTargetId = () => lifeBarUi.player.currentTarget.id;
        lifeBarUi.barPropertyValue = () => 'hpValue';
        lifeBarUi.barPropertyTotal = () => 'hpTotal';
        return lifeBarUi;
    }

    createUiScene()
    {
        let uiScene = {loaded: []};
        uiScene.load = {html: (templateKey, templatePath) => uiScene.loaded.push([templateKey, templatePath])};
        return uiScene;
    }

    async testTemplateLoadedOnlyWithEnemiesBars()
    {
        await this.test('the life template is loaded only when the enemies life bars are shown', async () => {
            let lifeBarUi = this.createLifeBarUi(false);
            let uiScene = this.createUiScene();
            this.assert.strictEqual(new TargetLifeUi({lifeBarUi}).preloadTemplate(uiScene), true);
            this.assert.deepStrictEqual(
                uiScene.loaded,
                [[UsersConst.TARGET_LIFE.TEMPLATE_KEY, UsersConst.TARGET_LIFE.TEMPLATE_PATH]]
            );
            lifeBarUi.barConfig.showEnemies = false;
            let noEnemiesScene = this.createUiScene();
            this.assert.strictEqual(new TargetLifeUi({lifeBarUi}).preloadTemplate(noEnemiesScene), false);
            this.assert.deepStrictEqual(noEnemiesScene.loaded, []);
        });
    }

    async testEnemyTargetShowsItsLife()
    {
        await this.test('an enemy target shows its current and total life in the target box', async () => {
            let target = {id: 'enemy-1', type: ObjectsConst.TYPE_OBJECT};
            let lifeBarUi = this.createLifeBarUi(target);
            this.assert.strictEqual(new TargetLifeUi({lifeBarUi}).showTargetLife(target), true);
            this.assert.deepStrictEqual(lifeBarUi.removed, [UsersConst.TARGET_LIFE.SELECTOR]);
            this.assert.deepStrictEqual(lifeBarUi.appended, [{
                selector: UsersConst.TARGET_LIFE.CONTAINER_SELECTOR,
                html: this.renderLife(12, 30)
            }]);
        });
    }

    async testNothingShownWithoutLifeToShow()
    {
        await this.test('a player, no enemies bars, no life data or no template removes the line only', async () => {
            let cases = {
                playerTarget: (lifeBarUi) => {
                    lifeBarUi.player.currentTarget = {id: 'session-1', type: GameConst.TYPE_PLAYER};
                },
                noTarget: (lifeBarUi) => {
                    lifeBarUi.player.currentTarget = false;
                },
                enemiesBarsOff: (lifeBarUi) => {
                    lifeBarUi.barConfig.showEnemies = false;
                },
                noLifeData: (lifeBarUi) => {
                    delete lifeBarUi.lifeDataByKey['enemy-1'];
                },
                noTemplate: (lifeBarUi) => {
                    delete lifeBarUi.templates[UsersConst.TARGET_LIFE.TEMPLATE_KEY];
                }
            };
            for(let caseKey of Object.keys(cases)){
                let lifeBarUi = this.createLifeBarUi({id: 'enemy-1', type: ObjectsConst.TYPE_OBJECT});
                cases[caseKey](lifeBarUi);
                let shown = new TargetLifeUi({lifeBarUi}).showTargetLife(lifeBarUi.player.currentTarget);
                this.assert.deepStrictEqual([caseKey, shown], [caseKey, false]);
                this.assert.deepStrictEqual([caseKey, lifeBarUi.removed], [caseKey, [UsersConst.TARGET_LIFE.SELECTOR]]);
                this.assert.deepStrictEqual([caseKey, lifeBarUi.appended], [caseKey, []]);
            }
        });
    }

    async testNothingShownForEnemyBarNotDrawn()
    {
        await this.test('a dead, disabled or missing enemy shows no life line', async () => {
            let objectsStates = {
                dead: {inState: GameConst.STATUS.DEATH},
                disabled: {inState: GameConst.STATUS.DISABLED},
                missing: false
            };
            for(let stateKey of Object.keys(objectsStates)){
                let target = {id: 'enemy-1', type: ObjectsConst.TYPE_OBJECT};
                let lifeBarUi = this.createLifeBarUi(target);
                lifeBarUi.objects['enemy-1'] = objectsStates[stateKey];
                let shown = new TargetLifeUi({lifeBarUi}).showTargetLife(target);
                this.assert.deepStrictEqual([stateKey, shown], [stateKey, false]);
                this.assert.deepStrictEqual([stateKey, lifeBarUi.appended], [stateKey, []]);
            }
        });
    }

    async testLifeUpdateOnlyForCurrentTarget()
    {
        await this.test('a life update re-renders the line only for the current target', async () => {
            let lifeBarUi = this.createLifeBarUi({id: 'enemy-1', type: ObjectsConst.TYPE_OBJECT});
            let targetLifeUi = new TargetLifeUi({lifeBarUi});
            lifeBarUi.lifeDataByKey['enemy-2'].hpValue = 3;
            this.assert.strictEqual(targetLifeUi.updateTargetLife('enemy-2'), false);
            this.assert.deepStrictEqual(lifeBarUi.removed, []);
            this.assert.deepStrictEqual(lifeBarUi.appended, []);
            lifeBarUi.lifeDataByKey['enemy-1'].hpValue = 5;
            this.assert.strictEqual(targetLifeUi.updateTargetLife('enemy-1'), true);
            this.assert.deepStrictEqual(lifeBarUi.removed, [UsersConst.TARGET_LIFE.SELECTOR]);
            this.assert.deepStrictEqual(lifeBarUi.appended.map(appended => appended.html), [this.renderLife(5, 30)]);
            lifeBarUi.objects['enemy-1'].inState = GameConst.STATUS.DEATH;
            this.assert.strictEqual(targetLifeUi.updateTargetLife('enemy-1'), false);
            this.assert.strictEqual(lifeBarUi.removed.length, 2, 'The dead target update removes the line');
            this.assert.strictEqual(lifeBarUi.appended.length, 1);
        });
    }

}

module.exports.TestTargetLifeUi = TestTargetLifeUi;
