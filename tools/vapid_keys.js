// vNEXT NOTIFICATIONS: prints a fresh VAPID key pair for phone notifications (Web Push). Run once, on the server or your own PC:
//   node tools/vapid_keys.js
// and put the three lines in the server's env file (e.g. /etc/emberweave.env) on EVERY game server, the same pair everywhere, then restart.
// Never commit them, never paste them in chat. A new pair later means every phone has to turn notifications on again.
'use strict';
const k=require('../server/web-push.js').generateVapidKeys();
console.log('VAPID_PUBLIC_KEY='+k.publicKey);
console.log('VAPID_PRIVATE_KEY='+k.privateKey);
console.log('VAPID_SUBJECT=mailto:support@emberweaveheroes.com');
