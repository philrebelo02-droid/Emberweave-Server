// v1526 control: test_arrival_order_1514 with every v1526 switch off (the v1525 behaviour) - tells a v1526 change from an older failure
Object.assign(process.env,{DB_STORE_SPLIT_ENDS:'0',SAVE_ROUTES_NAMED:'0',HTTP_TIMEOUTS:'0',SKY_BELL_NAMED:'0',DB_STORE_PLAN_TARGET_MS:'0',SKY_LOCK_TARGET_MS:'0',LOGIN_FAILS_ONLY:'0'});
require('./test_arrival_order_1514.js');
