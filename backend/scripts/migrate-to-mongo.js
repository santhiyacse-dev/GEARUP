/* Step 3: copy products, customers, orders and reviews from SQLite into MongoDB Atlas.
   Run inside the backend folder:
     npm run db:migrate              backup + copy + check
     npm run db:migrate -- --dry-run backup + read + check links only (writes nothing to MongoDB)

   Safe to run again: records keep their ids, so a second run updates the same records (no duplicates).
   The SQLite file is opened read-only and is never changed or deleted.
   Your connection string and password are never printed. */
const path = require('node:path');
const { connectMongo, closeMongo, mongoose, uriProblems, scrub } = require('../src/mongo');
const Mig = require('../src/migrate');

const dryRun = process.argv.includes('--dry-run');
const file = process.env.DB_FILE || Mig.DEFAULT_DB;
const rel = f => path.relative(path.join(__dirname, '..'), f).replace(/\\/g, '/');
const stop = (msg, extra = []) => { console.error('\n✖ Migration stopped: ' + msg); for (const x of extra) console.error('  → ' + x); console.error('  Nothing was deleted. Your SQLite data is unchanged.'); process.exitCode = 1; };

(async () => {
  let sqlite;
  try {
    /* 1. MongoDB must work first */
    if (!dryRun) {
      const problems = uriProblems();
      if (problems.length) return stop('MONGODB_URI in backend/.env needs fixing.', problems);
      console.log('1. Connecting to MongoDB …');
      try { await connectMongo(); await mongoose.connection.db.admin().ping(); }
      catch (e) { return stop('could not connect to MongoDB: ' + scrub(e.message), ['Run "npm run db:check" for a plain-English fix.']); }
      console.log(`   ✔ Connected (database "${mongoose.connection.name}")`);
    }

    /* 2. backup */
    console.log('2. Backing up the SQLite database …');
    sqlite = Mig.openReadOnly(file);
    const b = Mig.backupSqlite(sqlite, process.env.BACKUP_DIR || undefined);
    console.log(`   ✔ ${rel(b.dbFile)}  (complete copy, checked: same number of rows in every table)`);
    console.log(`   ✔ ${rel(b.jsonFile)}  (the same data as readable JSON)`);

    /* 3. read and check links */
    console.log('3. Reading SQLite (read-only) and checking links …');
    const d = Mig.readSqlite(sqlite);
    console.log(`   Found ${d.products.length} products, ${d.users.length} customers/owners, ${d.orders.length} orders (${d.orderItems} items), ${d.reviews.length} reviews`);
    const broken = Mig.checkLinks(d);
    if (broken.length) return stop(`${broken.length} broken link(s) in the SQLite data. They must be fixed before copying.`, broken.slice(0, 20));
    console.log('   ✔ Every order points to a real customer and real products; every review too.');
    if (dryRun) { console.log('\nDry run finished: nothing was written to MongoDB.'); return; }

    /* 4. write, all or nothing */
    console.log('4. Copying to MongoDB (one transaction: all records or none) …');
    const w = await Mig.writeMongo(require('../src/models'), d, { mongoose });
    for (const [k, v] of Object.entries(w)) console.log(`   ✔ ${k.padEnd(9)} new: ${v.inserted}, updated: ${v.updated}`);

    /* 5. verify */
    console.log('5. Reading everything back and comparing with SQLite, field by field …');
    const M = require('../src/models');
    const r = await Mig.verify(M, d);
    for (const [k, v] of Object.entries(r.counts)) console.log(`   ${v.sqlite === v.mongodb ? '✔' : '✖'} ${k.padEnd(9)} SQLite ${String(v.sqlite).padStart(4)}   MongoDB ${String(v.mongodb).padStart(4)}   (total in MongoDB: ${v.mongodbTotal})`);
    console.log(`   ${r.orderItems.sqlite === r.orderItems.mongodb ? '✔' : '✖'} order items SQLite ${r.orderItems.sqlite}   MongoDB ${r.orderItems.mongodb}`);
    const ok = r.mismatches.length === 0;
    await M.Migration.create({ source: 'sqlite:' + path.basename(file), backup: path.basename(b.dbFile), counts: r.counts, ok });
    if (!ok) return stop(`${r.mismatches.length} record(s) do not match.`, r.mismatches.slice(0, 20));
    console.log('\nStep 3 migration complete: every record in MongoDB matches SQLite.');
    console.log('The website still uses SQLite for now; your original data is untouched.');
  } catch (e) {
    stop(scrub(e.message), [/transaction/i.test(e.message) ? 'The transaction was cancelled, so nothing from this run was saved in MongoDB.' : 'Run the command again; records already copied are updated, not duplicated.']);
  } finally {
    if (sqlite) sqlite.close();
    await closeMongo();
  }
})();
