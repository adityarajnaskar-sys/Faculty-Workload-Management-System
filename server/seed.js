// npm run seed : deletes the database and loads the sample data again.
import { openDb } from './db.js';

const db = openDb(undefined, { reset: true });
console.log('Sample data loaded into', db.file);
db.close();
