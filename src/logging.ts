import * as vscode from "vscode";

let config = vscode.workspace.getConfiguration("rbx-maplefw-extension-vscode");

// Array that prevents the same message from showing up multiple times
let SpamAwayArray:string[] = [];
function CheckAndAddToSpamArray(text:string) {
    for (const oldText of Object.values(SpamAwayArray)) {
        if (oldText === text) return true;
    }
    let maxArraySize = config.get("logAntiSpamArraySize", 10);
    if (SpamAwayArray.length === maxArraySize) {
        SpamAwayArray.pop();
        SpamAwayArray.splice(0, 0, text);
    }
    return false;
}


export function LogMessage(text:string) {
    let configLevel = config.get("logLevel", "warning") as "message"|"warning"|"error";
    if (configLevel !== "message") return;
    if (CheckAndAddToSpamArray(text)) return;
    vscode.window.showInformationMessage(`${text}`);
    console.log(text);
}

export function LogWarning(text:string) {
    let configLevel = config.get("logLevel", "warning") as "message"|"warning"|"error";
    if (configLevel !== "message" && configLevel !== "warning") return;
    if (CheckAndAddToSpamArray(text)) return;
    vscode.window.showWarningMessage(`${text}`);
    console.warn(text);
}

export function LogError(text:string) {
    if (CheckAndAddToSpamArray(text)) return;
    vscode.window.showErrorMessage(`${text}`);
    console.error(text);
}