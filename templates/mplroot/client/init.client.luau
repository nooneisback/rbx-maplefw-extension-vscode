type PackInfo = {
    packageName: string;
    dependencies: {
        [string]: {
            version: {string},
            optional: boolean?,
        }
    }?,
    loadBefore: {string}?,
    loadAfter: {string}?,
    loadPath:string?,
}

local packInfos:{[string]:PackInfo} = {};


local toLoadListModule = script.toLoadList;
if (not toLoadListModule) then
    return;
end
for _, info in ipairs(require(toLoadListModule)::{PackInfo}) do
    if (not info.loadPath) then continue; end
    local name = info.packageName;
    info.dependencies = info.dependencies or {};
    info.loadAfter = info.loadAfter or {};
    info.loadBefore = info.loadBefore or {};
    info.starterPriority = info.starterPriority or 1;
    packInfos[name] = info;
end

-- turn load after into load before
for packName,packInfo in pairs(packInfos) do
    for _, packName1 in pairs(packInfo.loadAfter) do
        local packInfo1 = packInfo[packName1];
        if (not packInfo1) then
            continue;
        end
        local loadBefore1 = packInfo1.loadBefore;
        if (not table.find(loadBefore1, packName)) then
            table.insert(loadBefore1, packName);
        end
    end
end


local sortedPacks:{PackInfo} = {};
for packName, packInfo in pairs(packInfos) do
    local loadPriority = packInfo.starterPriority
    local foundIndex = #sortedPacks+1;
    for i,packInfo1 in ipairs(sortedPacks) do
        if (packInfo1.starterPriority > loadPriority) then
            foundIndex = i;
            break;
        end
    end
    table.insert(sortedPacks, foundIndex, packInfo);
end

local orderedPacks:{PackInfo} = {};
for _,packInfo in ipairs(sortedPacks) do
    local loadBefore = packInfo.loadBefore;
    local foundIndex = #orderedPacks+1;
    for _, packName1 in ipairs(loadBefore) do
        local packInfo1 = packInfos[packName1];
        local index1 = table.find(orderedPacks, packInfo1);
        if (index1) then
            foundIndex = math.min(foundIndex, index1);
        end
    end
    table.insert(orderedPacks, foundIndex, packInfo);
end

-- Init stage
local loadModuleNames = {};
local loadModuleList = {};
for _, packInfo in ipairs(orderedPacks) do
    local name = packInfo.Name;
    local path = packInfo.loadPath:split('/');

    local loadModule:ModuleScript|Script|LocalScript?;
    pcall(function()
        local last = game:GetService(path[1]);
        for i=2, #path do
            last = last:FindFirstChild(path[i]);
        end
        loadModule = last;
    end);


    if (loadModule) then
        if (loadModule:IsA("Script") or loadModule:IsA("LocalScript")) and not loadModule.Enabled then
            loadModule.Enabled = true;
        elseif (loadModule:IsA("ModuleScript")) then
            loadModuleNames[loadModule] = name;
            table.insert(loadModuleList, loadModule);
            local succ, errmsg = pcall(function()
                local mod = require(loadModule);
                local _ = mod.mapleOnInit and task.spawn(mod.mapleOnInit);
            end);
            if (not succ) then
                warn(`Failed to init server script of pack {name} with following error: {errmsg}`);
            end
        end
    end
end

-- Start stage
for _, loadModule:ModuleScript in ipairs(loadModuleList) do
    local name = loadModuleNames[loadModule];
    local succ, errmsg = pcall(function()
        local mod = require(loadModule);
        local _ = mod.mapleOnStart and task.spawn(mod.mapleOnStart);
    end);
    if (not succ) then
        warn(`Failed to start ServerScripts of pack {name} with following error: {errmsg}`);
    end
end