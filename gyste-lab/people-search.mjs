import {boundedSearch} from "./bounded-search.mjs";
import {rankPerson,normalizeName} from "./name-ranking.mjs";
import {createLatestSearch} from "./latest-search.mjs";
export function createPeopleSearch({fetchPage,apply,onError,pageSize=200,maxPages=3,maxResults=30}){
 const coordinator=createLatestSearch();
 return {cancel:()=>coordinator.cancel(),search(term){
 return coordinator.run(async current=>{
 if(normalizeName(term).length<2)return {results:[],complete:true,pages:0,cancelled:false};
 return boundedSearch({fetchPage,score:rankPerson,term,isCurrent:current,pageSize,maxPages,maxResults});
 },apply,onError);
 }};
}
