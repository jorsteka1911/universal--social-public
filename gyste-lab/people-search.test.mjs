import test from "node:test";
import assert from "node:assert/strict";
import {createPeopleSearch} from "./people-search.mjs";
const rows=[{user_id:"1",display_name:"Daylenes Pérez"},{user_id:"2",display_name:"Roberto"},{user_id:"3",display_name:"Mariana"}];
test("accent and i/y",async()=>{let result;const s=createPeopleSearch({fetchPage:async(o,n)=>rows.slice(o,o+n),apply:r=>result=r});await s.search("Dailenes Perez");assert.equal(result.results[0].user_id,"1");assert.equal(result.complete,true)});
test("short query avoids network",async()=>{let calls=0;const s=createPeopleSearch({fetchPage:async()=>{calls++;return []},apply:()=>{}});await s.search("a");assert.equal(calls,0)});
test("bounded incomplete results",async()=>{let result;const s=createPeopleSearch({fetchPage:async()=>rows.slice(0,1),pageSize:1,maxPages:2,apply:r=>result=r});await s.search("Daylenes");assert.equal(result.pages,2);assert.equal(result.complete,false);assert.equal(result.results.length,1)});
test("stale result ignored",async()=>{let release;const results=[];let calls=0;const s=createPeopleSearch({fetchPage:async()=>++calls===1?new Promise(r=>release=r):rows,apply:r=>results.push(r)});const old=s.search("Daylenes");await s.search("Mariana");release(rows);await old;assert.equal(results.length,1);assert.equal(results[0].results[0].user_id,"3")});
test("network failure reported",async()=>{let error;const s=createPeopleSearch({fetchPage:async()=>{throw Error("offline")},apply:()=>assert.fail(),onError:e=>error=e});assert.equal(await s.search("Mariana"),false);assert.equal(error.message,"offline")});
