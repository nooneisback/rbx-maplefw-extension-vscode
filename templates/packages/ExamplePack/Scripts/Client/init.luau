local env = "client";

return {
    mapleOnInit = function()
        print(env .. " init");
    end,
    mapleOnStart = function()
        print(env .. " start");
    end
}