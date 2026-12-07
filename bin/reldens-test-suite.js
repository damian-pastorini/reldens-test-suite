#! /usr/bin/env node

const { projectRequire, suiteRoot } = require('../tests/project-require');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { Logger, sc } = projectRequire('@reldens/utils');

class TestSuiteCommands
{

    static createTestsConfig()
    {
        let configPath = FileHandler.joinPaths(process.cwd(), 'tests', 'config.json');
        if(FileHandler.exists(configPath)){
            Logger.info('The tests config already exists, nothing copied: '+configPath);
            return true;
        }
        return TestSuiteCommands.copyToProject(['tests', 'config.json.dist'], configPath);
    }

    static copyLoadTestBot()
    {
        return TestSuiteCommands.copyToProject(
            ['theme', 'plugins', 'bot.js'],
            FileHandler.joinPaths(process.cwd(), 'theme', 'plugins', 'bot.js')
        );
    }

    static copyToProject(suiteFile, projectPath)
    {
        FileHandler.createFolder(FileHandler.getFolderName(projectPath));
        if(!FileHandler.copyFile(FileHandler.joinPaths(suiteRoot, ...suiteFile), projectPath)){
            Logger.critical('The file could not be copied: '+projectPath, FileHandler.error);
            return false;
        }
        Logger.info('Copied: '+projectPath);
        return true;
    }

}

let command = String(sc.get(process.argv, 2, ''));
if(!['createTestsConfig', 'copyLoadTestBot'].includes(command)){
    Logger.critical('Invalid command "'+command+'", use: createTestsConfig or copyLoadTestBot.');
    process.exit(1);
}
process.exit(TestSuiteCommands[command]() ? 0 : 1);
