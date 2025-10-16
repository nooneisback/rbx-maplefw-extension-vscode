import path from "path";
import { GetJsonUniversal } from "./jsonhandling";
import { workspace } from "vscode";
import { LogError, LogMessage, LogWarning } from "./logging";
import luajson from "lua-json";
import { StringIsServiceNameHash } from "./robloxservices";


type packDepsJson = {
    dependencies: Record<string, {
        version?: string[],    // format: - incompatible, = compatible, < older than, > newer than, <=, >=
        optional?: true,       // default:false Determines if this dependency is required
    }>,

    loadBefore?: string[],  // pack names to load after this pack
    loadAfter?: string[],   // pack names to load before this pack - these 2 values get combined for determining the load order

    runners?: {
        server?: string | string[],
        client?: string | string[],
        player?: string | string[],
    }
}

type RunnerInfo = {
    packageName: string;
    loadBefore?: string[];
    loadAfter?: string[];
    runnerPath: string;
}

type packPathsJson = Record<string, string>;

type packConfigJson = Record<string, unknown>;


export function ProcessPackageDependencies(packageName:string, serverRunnersList:RunnerInfo[], clientRunnersList:RunnerInfo[], playerRunnersList:RunnerInfo[]) {
    const workspacePath = workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    // Check json file validity
    let packDepsJson = GetJsonUniversal(path.join(workspacePath, "maplePackages", packageName, "packDeps.json")) as packDepsJson | false | undefined;
    if (packDepsJson === false) {
        return false;
    }
    // Ignore inexistent file
    if (packDepsJson === undefined) {
        LogMessage(`${packageName}/packDeps.json is missing`);
        return true;
    }

    // Check json value validity
    let loadBefore = packDepsJson.loadBefore;
    if (loadBefore !== undefined && !Array.isArray(loadBefore)) {
        LogError(`Invalid type in ${packageName}/packDeps.json[loadBefore]. \nloadBefore must be a string array.`);
        return false;
    }
    let loadAfter = packDepsJson.loadAfter;
    if (loadAfter !== undefined && !Array.isArray(loadAfter)) {
        LogError(`Invalid type in ${packageName}/packDeps.json[loadAfter]. \nloadAfter must be a string array.`);
        return false;
    }

    let runnersHash = packDepsJson.runners;
    if (runnersHash !== undefined) {
        let pushRunners = ((_runnerPaths:string[]|string|undefined, runnersList:RunnerInfo[])=>{
            let runnerPaths = _runnerPaths === undefined ? undefined : typeof(_runnerPaths) === "string" ?  [_runnerPaths] : _runnerPaths;
            if (runnerPaths === undefined || runnerPaths.length === 0) return;
            runnerPaths.forEach((runnerPath)=>{
                runnersList.push({
                    packageName: packageName,
                    loadBefore: packDepsJson.loadBefore,
                    loadAfter: packDepsJson.loadAfter,
                    runnerPath: runnerPath,
                });
            });
        });

        pushRunners(runnersHash.server, serverRunnersList);
        pushRunners(runnersHash.client, clientRunnersList);
        pushRunners(runnersHash.player, playerRunnersList);
    }

    return true;
}


export function ProcessPackagePaths(packageName:string, dataModelJson:any) {
    const workspacePath = workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    // Check json file validity
    let packPathsJson = GetJsonUniversal(path.join(workspacePath, "maplePackages", packageName, "packPaths.json")) as packPathsJson | false | undefined;
    if (packPathsJson === false) {
        return false;
    }
    if (packPathsJson === undefined) {
        LogMessage(`${packageName}/packPaths.json is missing`);
        return true;
    }

    // verify that all elements are strings
    let pathHash:Record<string,string> = {};
    for (const [relative,roblox] of Object.entries(packPathsJson as Record<string,string>)) {
        if (typeof(relative)!=="string" || typeof(roblox)!=="string") {
            LogError(`Invalid type in ${packageName}/packPaths.json[${relative}]. \nThis file must return a string:string record. \nGot ${typeof(relative)}:${typeof(roblox)}`);
            return false;
        }
        pathHash[relative] = roblox;
    }

    for (const [relativePathStr, robloxPathStr] of Object.entries(pathHash)) {
        let rojoPathStr = path.join("maplePackages", packageName, relativePathStr);
        let robloxPathArr:string[] = []; {
            // get rid of empty path names like //
            robloxPathStr.split('/').forEach((name)=>{
                name = name.trim();
                if (name.length === 0) return;
                robloxPathArr.push(name);
            });
        }

        let lastJson = dataModelJson;
        let lastIndex = robloxPathArr.length-1;

        robloxPathArr.forEach((name:string, i:number) => {
            if (name.length === 0) return;
            let nextJson = lastJson[name];
            if (i === lastIndex) {
                lastJson[name] = {
                    "$path": rojoPathStr,
                };
                return;
            } else if (nextJson === undefined) {
                lastJson[name] = nextJson = {
                    "$className": (i===0 && StringIsServiceNameHash[name]===true)? name : "Folder",
                };
                if (i===0 && StringIsServiceNameHash[name]!==true) {
                    LogWarning(`${name} is not a valid Roblox service name`);
                }
            }
            lastJson = nextJson;
        });
    }

    return true;
}


export function ProcessPackageConfig(packageName:string, globalConfigJson:any) {
    const workspacePath = workspace.workspaceFolders![0].uri.fsPath;
    if (workspacePath === undefined) {
        LogError("No workspace is open");
        return false;
    }

    // Check json file validity
    let packConfigJson = GetJsonUniversal(path.join(workspacePath, "maplePackages", packageName, "packConfig.json")) as packConfigJson | false | undefined;
    if (packConfigJson === false) {
        return false;
    }
    if (packConfigJson === undefined) {
        LogMessage(`${packageName}/packConfig.json is missing`);
        return true;
    }

    let scan = function(packParent:any, globalParent:any) {
        Object.keys(packParent).forEach((key:string)=>{
            if (typeof(key)!=="string") {
                throw new Error(`Invalid type in ${packageName}/packConfig.json. \nThis file must return a string:unknown record.`);
            }
            let packValue = packParent[key];
            if (typeof(packValue)==="object" && !Array.isArray(packValue)) {
                let globalValue = globalParent[key];
                if (globalValue === undefined) {
                    globalParent[key] = globalValue = {};
                }
                scan(packValue, globalValue);
            } else {
                globalParent[key] = packValue;
            }
        });
    };

    try {
        scan(packConfigJson, globalConfigJson);
    } catch(err) {
        LogError(err as string);
        return false;
    }

    return true;
}