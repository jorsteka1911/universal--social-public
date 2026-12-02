import {createHealthMonitor} from "./health-monitor.mjs";
import {recommendRecovery} from "./recovery-policy.mjs";
export function createResilience(options){const monitor=createHealthMonitor(options);return {observe(module,outcome,operation){if(!["read","write"].includes(operation)||!monitor.record(module,outcome))return {accepted:false,action:"review"};const status=monitor.status(module);let action=recommendRecovery(status,operation);if(operation==="write"&&outcome!=="ok")action="preserve-draft";return {accepted:true,status,action}},status:module=>monitor.status(module)}}
