'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.MAIL_TABS_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const a=page.indexOf('function renderMailTabs('),b=page.indexOf('function renderMail()',a);
assert(a>=0&&b>a,'mail uses a keyboard-operable tab strip');
const items=[['inbox','Inbox',2],['war','War',1],['mines','Mines',0],['scouts','Scouts',0]];
let current=[],html='',saved=0,badges=0;
const document={activeElement:null};
const tabs={
  contains:el=>current.includes(el),
  querySelectorAll:()=>current,
  set innerHTML(s){
    html=s; current=[...s.matchAll(/<button type="button" class="tab[^"]*" data-t="([^"]+)" aria-pressed="([^"]+)" aria-controls="mailBody">/g)].map(m=>({
      dataset:{t:m[1]},pressed:m[2],focus(o){assert.equal(o.preventScroll,true);document.activeElement=this;}
    }));
  }
};
const ctx=vm.createContext({mailTab:'inbox',document,G:{mail:{inbox:[{read:false}],war:[{read:false}]}},
  saveG(){saved++;},updateMailBadges(){badges++;},renderMail(){ctx.renderMailTabs(tabs,items);}});
vm.runInContext(page.slice(a,b),ctx);
ctx.renderMail();
assert.equal(current.length,4);
assert.equal(current[0].pressed,'true');
assert.match(html,/<span class="cnt">2<\/span>/);
const oldWar=current[1];
document.activeElement=oldWar;
oldWar.onclick(); // Native Enter/Space both dispatch a click.
assert.equal(saved,1); assert.equal(badges,1);
assert.equal(ctx.mailTab,'war');
assert.equal(ctx.G.mail.war[0].read,true);
assert.equal(ctx.G.mail.inbox[0].read,false);
assert.equal(current[0].pressed,'false'); assert.equal(current[1].pressed,'true');
assert.notEqual(current[1],oldWar);
assert.equal(document.activeElement,current[1]);
const outside={};
document.activeElement=outside; ctx.renderMail();
assert.equal(document.activeElement,outside,'background mail refresh does not steal focus');
console.log('Mail tabs are keyboard-operable and preserve focus, selected tab and current unread behavior');
