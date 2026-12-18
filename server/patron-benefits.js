/* v1093 THE PATRON BENEFITS - generated 9 Oct 2026 from Phil's benefit chart.
   Phil: "Make what we have so far the standard, and we will adjust." What each level ADDS, in Phil's words; the server's numbers
   for the same rows live in PATRON / PATRON_ROWS in server.js. v1570 (Phil 15 + 18 Dec: "The egp and edp is meant to have a limit to using cards per day"):
   the attack lines say how many attack cards a day can be USED (never bought).
   v1574 (Phil 18 Dec): Skyfall lines by Patron level (3 at EGP 0, 4 at EGP 5, 5 at EGP 11, 6 at EDP 1, 7 at EDP 8 = PATRON_ROWS / PATRON_EDP_ROWS warLines);
   "Unlocks Arena instant reset" (never built) and "5 heroes on a guild war line" (every player already fields 5 heroes a line) are gone. Shared by the server (require) and the client (window.PATRON_BENEFITS). */
(function(root){
  const PATRON_BENEFITS={
 "egp": [
  [
   "15 city attacks a day",
   "1 stamina purchase and 1 gold purchase a day",
   "cannot use attack cards",
   "3 Skyfall lines"
  ],
  [
   "Unlocks auto ultimates (everyone else at level 30)",
   "Unlocks a 2nd stamina & gold purchase",
   "5% rebate on purchases"
  ],
  [
   "3 stamina & 3 gold purchases a day",
   "1 Elite stage reset a day",
   "7% rebate on purchases"
  ],
  [
   "16 city attacks a day",
   "Unlocks attack cards: 1 card a day (+10 attacks each)",
   "4 stamina & 4 gold purchases a day",
   "2 Elite stage resets a day",
   "Unlocks buying Arena resets: 1 purchase a day",
   "10% rebate on purchases"
  ],
  [
   "5 stamina & 6 gold purchases a day",
   "3 Elite stage resets a day",
   "2 Arena reset purchases a day",
   "15% rebate on purchases"
  ],
  [
   "2 attack cards a day",
   "6 stamina & 8 gold purchases a day",
   "4 Elite stage resets a day",
   "3 Arena reset purchases a day",
   "4 Skyfall lines",
   "+1 army out on the world map at once",
   "20% rebate on purchases"
  ],
  [
   "17 city attacks a day",
   "7 stamina & 10 gold purchases a day",
   "5 Elite stage resets a day",
   "4 Arena reset purchases a day",
   "1 Vault reset a day",
   "50% chance of double gold when buying gold",
   "30% rebate on purchases"
  ],
  [
   "8 stamina & 12 gold purchases a day (gold cap)",
   "6 Elite stage resets a day",
   "5 Arena reset purchases a day",
   "2 Vault resets a day",
   "40% rebate on purchases"
  ],
  [
   "9 stamina purchases a day",
   "7 Elite stage resets a day",
   "6 Arena reset purchases a day",
   "Mines gather for 2 extra hours",
   "+2 armies out on the world map at once",
   "50% rebate on purchases"
  ],
  [
   "18 city attacks a day",
   "3 attack cards a day",
   "10 stamina purchases a day",
   "8 Elite stage resets a day",
   "7 Arena reset purchases a day",
   "10% off 2 items in the Shady Market",
   "60% rebate on purchases"
  ],
  [
   "11 stamina purchases a day",
   "70% rebate on purchases"
  ],
  [
   "Unlocks the Mythical Pool (400 diamonds a wish — odds below)",
   "12 stamina purchases a day (stamina cap)",
   "3 Vault resets a day",
   "Mines gather for 4 extra hours",
   "Declare war on a whole guild",
   "5 Skyfall lines",
   "80% rebate on purchases"
  ],
  [
   "19 city attacks a day",
   "20% off 2 items in the Shady Market",
   "90% rebate on purchases"
  ],
  [
   "4 attack cards a day",
   "4 Vault resets a day",
   "100% rebate on purchases"
  ],
  [
   "+3 armies out on the world map at once",
   "110% rebate on purchases"
  ],
  [
   "20 city attacks a day",
   "5 attack cards a day",
   "5 Vault resets a day",
   "Mines gather for 6 extra hours",
   "30% off 2 items in the Shady Market",
   "Exclusive chat bubble",
   "Unlocks the prestige to EDP",
   "120% rebate on purchases"
  ]
 ],
 "edp": [
  null,
  [
   "Keeps every EGP 15 benefit",
   "EDP badge and diamond name color",
   "6 Skyfall lines",
   "125% rebate on purchases",
   "+3.3% more wall damage on every city attack hit"
  ],
  [
   "City wall recovers 10% faster",
   "130% rebate on purchases",
   "+6.7% more wall damage on every city attack hit"
  ],
  [
   "21 city attacks a day",
   "6 attack cards a day",
   "135% rebate on purchases",
   "+10% more wall damage on every city attack hit"
  ],
  [
   "Armies march 5% faster on the world map",
   "140% rebate on purchases",
   "+13.3% more wall damage on every city attack hit"
  ],
  [
   "+1 army out on the world map at once (6)",
   "City wall recovers 22% faster",
   "Armies march 8% faster",
   "145% rebate on purchases",
   "+16.7% more wall damage on every city attack hit"
  ],
  [
   "22 city attacks a day",
   "7 attack cards a day",
   "150% rebate on purchases",
   "+20% more wall damage on every city attack hit"
  ],
  [
   "Armies march 12% faster",
   "155% rebate on purchases",
   "+23.3% more wall damage on every city attack hit"
  ],
  [
   "City wall recovers 35% faster",
   "7 Skyfall lines",
   "160% rebate on purchases",
   "+26.7% more wall damage on every city attack hit"
  ],
  [
   "23 city attacks a day",
   "8 attack cards a day",
   "Armies march 16% faster",
   "165% rebate on purchases",
   "+30% more wall damage on every city attack hit"
  ],
  [
   "+1 army out on the world map at once (7)",
   "City wall recovers 50% faster",
   "Armies march 20% faster",
   "170% rebate on purchases",
   "+33.3% more wall damage on every city attack hit"
  ],
  [
   "Mines gather for 8 extra hours",
   "175% rebate on purchases",
   "+36.7% more wall damage on every city attack hit"
  ],
  [
   "24 city attacks a day",
   "9 attack cards a day",
   "180% rebate on purchases",
   "+40% more wall damage on every city attack hit"
  ],
  [
   "Mines gather for 10 extra hours",
   "185% rebate on purchases",
   "+43.3% more wall damage on every city attack hit"
  ],
  [
   "Armies march 25% faster",
   "190% rebate on purchases",
   "+46.7% more wall damage on every city attack hit"
  ],
  [
   "25 city attacks a day",
   "10 attack cards a day",
   "+1 army out on the world map at once (8)",
   "Exclusive EDP chat bubble and frame",
   "195% rebate on purchases",
   "+50% more wall damage on every city attack hit"
  ],
 ]
};
  if(typeof module!=='undefined'&&module.exports) module.exports=PATRON_BENEFITS; else root.PATRON_BENEFITS=PATRON_BENEFITS;
})(typeof window!=='undefined'?window:globalThis);
