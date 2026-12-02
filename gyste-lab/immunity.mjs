import {createResilience} from "./resilience.mjs";
import {createIncidentMemory} from "./incident-memory.mjs";
// Advisory only. No account restrictions, network retries or persistent user data.
export function createImmunity({health,capacity=18,repeatAt=3}={}) {
  if(!Number.isInteger(repeatAt)||repeatAt<2||repeatAt>100)throw new TypeError("Invalid repeat threshold");
  const resilience=createResilience(health),memory=createIncidentMemory({capacity});
  return {
    observe(module,outcome,operation){
      const result=resilience.observe(module,outcome,operation);
      if(!result.accepted)return result;
      if(outcome!=="ok")memory.record(module,outcome);
      const count=outcome==="ok"?0:(memory.snapshot().find(e=>e.module===module&&e.type===outcome)?.count??0);
      return {...result,recurrence:count,reviewSuggested:count>=repeatAt};
    },
    status:module=>resilience.status(module),
    incidents:()=>memory.snapshot()
  };
}
