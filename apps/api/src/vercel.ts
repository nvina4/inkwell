import { attachDatabasePool } from '@vercel/functions';
import { bootstrap } from './bootstrap.js';
import { loadApiConfig } from './config.js';

const inkwell = bootstrap(loadApiConfig());

attachDatabasePool(inkwell.pool);

export default inkwell.app;
