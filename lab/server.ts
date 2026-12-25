import { Pool } from 'pg';
import { api } from './api.js';
const host = process.env.QA_HOST ?? '127.0.0.1';
const db = process.env.QA_DATABASE_URL
  ? new Pool({ connectionString: process.env.QA_DATABASE_URL })
  : undefined;
api(db).listen(4317, host, () => console.log(`http://${host}:4317/v1/listings`));
