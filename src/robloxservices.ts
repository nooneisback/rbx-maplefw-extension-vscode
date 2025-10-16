export const RobloxServicesArray = [
    "Workspace",
    "ServerScriptService",
    "ServerStorage",
    "ReplicatedStorage",
    "ReplicatedFirst",
    "StarterPlayer",
    "Lighting",
];

export const StringIsServiceNameHash:Record<string,boolean|undefined> = {};

RobloxServicesArray.forEach((name)=>{
    StringIsServiceNameHash[name] = true;
});