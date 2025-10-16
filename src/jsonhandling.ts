import * as json5 from "json5";
import * as fs from "fs";
import { LogError } from "./logging";

let jsonCache:Record<string, any> = {};

function StripExtension(filePath:string):string {
    let arr = filePath.split("/");
    let last = arr[arr.length - 1];
    if (last.includes(".")) {
        return filePath.substring(0, filePath.lastIndexOf("."));
    }
    return filePath;
}

export function AddToJsonCache(jsonPath:string, jsonObject:any) {
    jsonCache[StripExtension(jsonPath)] = jsonObject;
}

export function RemoveFromJsonCache(jsonPath:string) {
    delete jsonCache[StripExtension(jsonPath)];
}

export function RemoveFromJsonCacheIfStartsWith(startsWithPath:string) {
    Object.keys(jsonCache).forEach((jsonPath)=>{
        if (jsonPath.startsWith(startsWithPath)) delete jsonCache[jsonPath];
    });
}

export function ClearJsonCache() {
    jsonCache = {};
}

// Automatically reads json, json5 and jsonc extensions and adds to cache
export function GetJsonUniversal(baseJsonPath:string) {
    let jsonObject = jsonCache[baseJsonPath];
    if (jsonObject!==undefined) return jsonObject;

    let finalPath:string;
    if (fs.existsSync(baseJsonPath)) {
        finalPath = baseJsonPath;
    } else if (fs.existsSync(baseJsonPath+'5')) {
        finalPath = baseJsonPath+'5';
    } else if (fs.existsSync(baseJsonPath+'c')) {
        finalPath = baseJsonPath+'c';
    } else {
        LogError(`Missing file ${baseJsonPath}`);
        return false;
    }

    try {
        jsonObject = json5.parse(fs.readFileSync(finalPath, "utf8"));
    } catch(err) {
        LogError(`Invalid json file ${baseJsonPath}. Error: ${err}`);
        return false;
    }
    AddToJsonCache(baseJsonPath, jsonObject);
    return jsonObject;
}