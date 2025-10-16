import * as vscode from 'vscode';
import * as fs from 'fs';
import path from 'path';
import { LogMessage, LogWarning, LogError } from './logging';
import * as luajson from "lua-json";
import { ClearJsonCache, GetJsonUniversal, RemoveFromJsonCache } from './jsonhandling';
import { error } from 'console';
import { RobloxServicesArray } from './robloxservices';
import { ProcessPackageConfig, ProcessPackageDependencies, ProcessPackagePaths } from './packageHandling';
import { execSync } from 'child_process';



let extensionContext:vscode.ExtensionContext = undefined as any;




// Fixes rojo json so that all important instances are already present
function CreateRojoJson(projectName:string) {
    return {
        name: projectName,
        tree: { "$className": "DataModel",
            Workspace: { "$className": "Workspace",
                Camera: { "$className": "Camera" }
            },
            ServerScriptService: { "$className": "ServerScriptService" ,
                "_ServerRoot": {"$path": "root_"+projectName+"/server"},
            },
            ServerStorage: { "$className": "ServerStorage" },
            ReplicatedStorage: { "$className": "ReplicatedStorage" },
            ReplicatedFirst: { "$className": "ReplicatedFirst" ,
                "_ClientRoot": {"$path": "root_"+projectName+"/client"},
                "MapleConfig": {"$path": "root_"+projectName+"/config"},
            },
            Lighting: { "$className": "Lighting" },
            StarterPlayer: { "$className": "StarterPlayer",
                StarterPlayerScripts: { "$className": "StarterPlayerScripts" ,
                "_PlayerRoot": {"$path": "root_"+projectName+"/player"},
            },
                StarterCharacterScripts: { "$className": "StarterCharacterScripts" },
            },
        }
    } as any;
}


// Creates new maple project
function CreateProject(projectName:string) {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    try {
        fs.accessSync(workspacePath, fs.constants.W_OK);
    } catch {
        LogError(`Workspace ${workspacePath} is not writable`);
        return false;
    }
    let maplePath = path.join(workspacePath, projectName+".maple.json5");
    if (fs.existsSync(maplePath)) {
        LogError(`Maple project ${projectName} already exists.`);
        return false;
    }
    let mapleContents = [
        "{",
        "    // Maple uses JSON5 to allow comments and trailing commas. Install a JSON5 extension to get rid of syntax errors.",
        "",
        "    // Packages not listed here will not be included in the project.",
        "    packsToLoad: [",
        "        'ExamplePack'",
        "    ],",
        "}",
    ].join('\n');
    fs.writeFileSync(maplePath, mapleContents);
    if (!RepairProject(projectName)) return false;
    if (!UpdateProject(projectName)) return false;
    return true;
}


// Restores missing files in project
function RepairProject(projectName:string) {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    try {
        fs.accessSync(workspacePath, fs.constants.W_OK);
    } catch {
        LogError(`Workspace ${workspacePath} is not writable`);
        return false;
    }

    let maplePath = path.join(workspacePath, projectName+".maple.json5");
    if (!fs.existsSync(maplePath)) {
        LogError(`Maple project ${projectName} doesn't exist.`);
        return false;
    }

    let rootPath = path.join(workspacePath, `root_${projectName}`);
    if (!fs.existsSync(rootPath)) {
        fs.cpSync(path.join(extensionContext.extensionPath, "templates/mplroot"), rootPath, {recursive: true});
    }

    let packPath = path.join(workspacePath, "maplePackages");
    if (!fs.existsSync(packPath)) {
        fs.cpSync(path.join(extensionContext.extensionPath, "templates/packages"), packPath, {recursive: true});
    }
    return true;
}


// Updates entire project (package added / removed)
function UpdateProject(projectName:string) {
    let success = true;
    if (!UpdateProjectPaths(projectName)) success = false;
    if (!UpdateProjectConfig(projectName)) success = false;
    if (!UpdateProjectDependencies(projectName)) success = false;
    return success;
}


// Updates only package paths
function UpdateProjectPaths(projectName:string) : boolean {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    let mapleJson = GetJsonUniversal(path.join(workspacePath, projectName+".maple.json5"));
    if (mapleJson === false) return false;

    let rojoJson = CreateRojoJson(projectName);
    (mapleJson["packsToLoad"] ?? []).forEach((packName:string)=>{
        ProcessPackagePaths(packName, rojoJson["tree"]);
    });
    
    try {
        fs.writeFileSync(path.join(workspacePath, projectName+".project.json"), JSON.stringify(rojoJson, undefined, 4));
    } catch (err) {
        LogError(`Failed to write ${projectName}.project.json}. ${(err as Error).toString()}`);
        return false;
    }

    return true;
}


// Updates package configs
function UpdateProjectConfig(projectName:string) : boolean {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    let mapleJson = GetJsonUniversal(path.join(workspacePath, projectName+".maple.json5"));
    if (mapleJson === false) return false;

    let configJson = {} as any;
    (mapleJson["packsToLoad"] ?? []).forEach((packName:string)=>{
        ProcessPackageConfig(packName, configJson);
    });

    try {
        let configLua = luajson.format(configJson, {
            singleQuote: false,
            spaces: 4,
        });
        fs.writeFileSync(path.join(workspacePath, `root_${projectName}`, "config", "init.luau"), configLua);
    } catch (err) {
        LogError(`Failed to covert and write config of project ${projectName} as luau. ${(err as Error).toString()}`);
        return false;
    }

    return true;
}


// Updates only package configs
function UpdateProjectDependencies(projectName:string) : boolean {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    let mapleJson = GetJsonUniversal(path.join(workspacePath, projectName+".maple.json5"));
    if (mapleJson === false) return false;

    let serverRunners:any[] = [];
    let clientRunners:any[] = [];
    let playerRunners:any[] = [];
    (mapleJson["packsToLoad"] ?? []).forEach((packName:string)=>{
        ProcessPackageDependencies(packName, serverRunners, clientRunners, playerRunners);
    });

    try {
        let serverRunnersLua = luajson.format(serverRunners, {
            singleQuote: false,
            spaces: 4,
        });
        let clientRunnersLua = luajson.format(clientRunners, {
            singleQuote: false,
            spaces: 4,
        });
        let playerRunnersLua = luajson.format(playerRunners, {
            singleQuote: false,
            spaces: 4,
        });
        fs.writeFileSync(path.join(workspacePath, `root_${projectName}`, "server", "runnersList.luau"), serverRunnersLua);
        fs.writeFileSync(path.join(workspacePath, `root_${projectName}`, "client", "runnersList.luau"), clientRunnersLua);
        fs.writeFileSync(path.join(workspacePath, `root_${projectName}`, "player", "runnersList.luau"), playerRunnersLua);
    } catch (err) {
        LogError(`Failed to covert and write runner info of project ${projectName} as luau. ${(err as Error).toString()}`);
        return false;
    }

    return true;
}


// Gets all project jsons
function GetAllProjectJsons() {
    const workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        throw new Error("No workspace is open");
    }

    let jsonHash:Record<string, any> = {};

    let projectNameList:string[] = [];
    try {
        fs.readdirSync(workspacePath).forEach((name)=>{
            if (!fs.lstatSync(path.join(workspacePath, name)).isFile() || !name.endsWith(".maple.json5")) return;
            let projectName = name.substring(0, name.length-".maple.json5".length);
            projectNameList.push(projectName);
        });
    } catch (err) {
        LogError(`Inaccessible workspace. ${(err as Error).toString()}`);
        throw new Error(`Inaccessible workspace. ${(err as Error).toString()}`);
    }
    

    projectNameList.forEach((projectName)=>{
        let projectJson = GetJsonUniversal(path.join(workspacePath, projectName+".maple.json5"));
        if (projectJson === false || projectJson === undefined) {
            LogError(`Invalid maple project file ${projectName}.maple.json5.`);
            return;
        }
        jsonHash[projectName] = projectJson;
    });

    return jsonHash;
}


let watchers: vscode.FileSystemWatcher[] = [];
export function activate(_context: vscode.ExtensionContext) {
    extensionContext = _context;
    console.log("Maple Framework extension activated");

    extensionContext.subscriptions.push(vscode.commands.registerCommand("rbx-maplefw-extension-vscode.createProject", () => {
        let workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
        vscode.window.showInputBox({
            title: "Create new maple project",
            placeHolder: "default",
        }).then((name)=>{
            if (name === undefined) return;
            if (name === "") name = "default";
            CreateProject(name);
        });
    }));

    extensionContext.subscriptions.push(vscode.commands.registerCommand("rbx-maplefw-extension-vscode.repairProject", () => {
        let workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
        let projectNames:string[] = [];
        fs.readdirSync(workspacePath).forEach((name)=>{
            if (!fs.lstatSync(path.join(workspacePath, name)).isFile()) return;
            if (!name.endsWith(".maple.json5")) return;
            let projectName = name.substring(0, name.length-".maple.json5".length);
            projectNames.push(projectName);
        });
        if (projectNames.length === 0) {
            throw new Error("No project files found");
        }
        vscode.window.showQuickPick(projectNames, {
            canPickMany: false,
        }).then((selection)=>{
            if (selection===undefined) return;
            RepairProject(selection);
        });
    }));

    extensionContext.subscriptions.push(vscode.commands.registerCommand("rbx-maplefw-extension-vscode.forceUpdate", () => {
        let workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
        let projectNames:string[] = [];
        fs.readdirSync(workspacePath).forEach((name)=>{
            if (!fs.lstatSync(path.join(workspacePath, name)).isFile()) return;
            if (!name.endsWith(".maple.json5")) return;
            let projectName = name.substring(0, name.length-".maple.json5".length);
            projectNames.push(projectName);
        });
        if (projectNames.length === 0) {
            throw new Error("No project files found");
        } else if (projectNames.length === 1) {
            UpdateProject(projectNames[0]);
        } else {
            vscode.window.showQuickPick(projectNames, {
                canPickMany: false,
            }).then((selection)=>{
                if (selection===undefined) return;
                UpdateProject(selection);
            });
        }
    }));

    extensionContext.subscriptions.push(vscode.commands.registerCommand("rbx-maplefw-extension-vscode.regenerateSourcemap", () => {
    let workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
        let sourcemapStr = execSync(`cd ${workspacePath} && rojo sourcemap`, {encoding: "utf8"});
        if (sourcemapStr.startsWith("[ERROR")) throw new Error(sourcemapStr);
        fs.writeFileSync(path.join(workspacePath, 'sourcemap.json'), sourcemapStr);
    }));


    // Only activate watchers if a workspace folder is open
    let workspacePath = vscode.workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) return;


    // Create project watchers and add them to a list to dispose on deactivation
    let mapleWatcher = vscode.workspace.createFileSystemWatcher(path.join(workspacePath, "*.maple.json5"));
    let packWatcher = vscode.workspace.createFileSystemWatcher(path.join(workspacePath, "maplePackages/*"));
    let pathWatcher = vscode.workspace.createFileSystemWatcher(path.join(workspacePath, "maplePackages/*/packPaths.json*"));
    let depsWatcher = vscode.workspace.createFileSystemWatcher(path.join(workspacePath, "maplePackages/*/packDeps.json*"));
    let confWatcher = vscode.workspace.createFileSystemWatcher(path.join(workspacePath, "maplePackages/*/packConfig.json*"));
    watchers.push(mapleWatcher, packWatcher, pathWatcher, depsWatcher, confWatcher);


    mapleWatcher.onDidChange((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        let changeFileName = changePath.fsPath.split(path.sep).pop()!;
        let extLeng = changeFileName.endsWith("json") ? ".maple.json".length : ".maple.json5".length;
        let projectName = changeFileName.substring(0, changeFileName.length-extLeng);
        RemoveFromJsonCache(changePath.fsPath);
        UpdateProject(projectName);
    });

    packWatcher.onDidCreate((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        let packName = changePath.fsPath.split(path.sep).pop()!;
        let projectJsonHash = GetAllProjectJsons();
        Object.keys(projectJsonHash).forEach((projectName)=>{
            let projectJson = projectJsonHash[projectName];
            if ((projectJson["packsToLoad"] as string[] ?? []).includes(packName)) {
                UpdateProject(projectName);
            }
        });
    });
    packWatcher.onDidDelete((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        let packName = changePath.fsPath.split(path.sep).pop()!;
        let projectJsonHash = GetAllProjectJsons();
        Object.keys(projectJsonHash).forEach((projectName)=>{
            let projectJson = projectJsonHash[projectName];
            if ((projectJson["packsToLoad"] as string[] ?? []).includes(packName)) {
                UpdateProject(projectName);
            }
        });
    });

    pathWatcher.onDidChange((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        RemoveFromJsonCache(changePath.fsPath);
        let filePath = changePath.fsPath.split(path.sep);
        filePath.pop();
        let packName = filePath.pop()!;
        let projectJsonHash = GetAllProjectJsons();
        Object.keys(projectJsonHash).forEach((projectName)=>{
            let projectJson = projectJsonHash[projectName];
            if ((projectJson["packsToLoad"] as string[] ?? []).includes(packName)) {
                UpdateProjectPaths(projectName);
            }
        });
    });

    depsWatcher.onDidChange((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        RemoveFromJsonCache(changePath.fsPath);
        let filePath = changePath.fsPath.split(path.sep);
        filePath.pop();
        let packName = filePath.pop()!;
        let projectJsonHash = GetAllProjectJsons();
        Object.keys(projectJsonHash).forEach((projectName)=>{
            let projectJson = projectJsonHash[projectName];
            if ((projectJson["packsToLoad"] as string[] ?? []).includes(packName)) {
                UpdateProjectDependencies(projectName);
            }
        });
    });

    confWatcher.onDidChange((changePath)=>{
        console.log(`${changePath.fsPath!} has changed`);
        RemoveFromJsonCache(changePath.fsPath);
        let filePath = changePath.fsPath.split(path.sep);
        filePath.pop();
        let packName = filePath.pop()!;
        let projectJsonHash = GetAllProjectJsons();
        Object.keys(projectJsonHash).forEach((projectName)=>{
            let projectJson = projectJsonHash[projectName];
            if ((projectJson["packsToLoad"] as string[] ?? []).includes(packName)) {
                UpdateProjectConfig(projectName);
            }
        });
    });
}


export function deactivate() {
    // dispose of all watchers on deactivation
    watchers.forEach((item)=>item.dispose());
    watchers = [];
    // get rid of all cached jsons
    ClearJsonCache();
}
