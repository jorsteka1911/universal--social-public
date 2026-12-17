import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../index.html',import.meta.url),'utf8');

test('login and recovery route form submission according to the visible mode',()=>{
 const form={},loginButton={type:'submit'},resetButton={type:'button',focus(){}};
 const resetPanel={hidden:true,scrollIntoView(){}},credentials={hidden:false};
 const values={},calls=[];
 const nodes={
  forgot:{setAttribute(k,v){values[k]=v;},focus(){calls.push('focus-login');}},
  'reset-panel':resetPanel,'login-credentials':credentials,login:loginButton,'send-reset':resetButton,
  'cancel-reset':{},'reset-status':{},email:{value:'',focus(){calls.push('focus-email');}},
 };
 const start=source.indexOf('const forgot=document.getElementById("forgot")'),end=source.indexOf('signupForm.onsubmit',start);
 assert.ok(start>=0&&end>start);
 vm.runInNewContext(source.slice(start,end),{
  document:{getElementById:id=>nodes[id]},loginForm:form,authBusy:false,validEmail:()=>false,
  login:()=>calls.push('login'),sendPasswordReset:()=>calls.push('reset'),
 });
 const submit=()=>form.onsubmit({preventDefault(){}});
 submit();
 nodes.forgot.onclick();
 assert.equal(resetPanel.hidden,false);assert.equal(credentials.hidden,true);
 assert.equal(resetButton.type,'submit');assert.equal(loginButton.type,'button');
 assert.equal(values['aria-expanded'],'true');submit();
 nodes['cancel-reset'].onclick();
 assert.equal(resetPanel.hidden,true);assert.equal(credentials.hidden,false);
 assert.equal(resetButton.type,'button');assert.equal(loginButton.type,'submit');
 assert.equal(values['aria-expanded'],'false');submit();
 assert.deepEqual(calls,['login','focus-email','reset','focus-login','login']);
});
