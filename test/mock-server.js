'use strict';
require('./mock');
const { startServer } = require('../server');
startServer(Number(process.env.PORT) || 0).then(({ url }) => console.log(url));
