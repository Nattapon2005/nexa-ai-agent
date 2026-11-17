import { test } from "node:test";
import assert from "node:assert/strict";
import { isGuildAdmin } from "../apps/web/src/lib/guild-permissions";
test("guild owners, administrators and server managers get the admin workspace",()=>{
 for(const guild of [{owner:true,permissions:"0"},{owner:false,permissions:"8"},{owner:false,permissions:"32"}]) assert.equal(isGuildAdmin(guild),true);
});
test("ordinary membership and unrelated permissions never grant admin",()=>{
 for(const permissions of ["0","1024","1048576","134217728","invalid"]) assert.equal(isGuildAdmin({owner:false,permissions}),false);
});
