/* Step 2 test: can the backend reach your MongoDB Atlas database?
   Run inside the backend folder:   npm run db:check

   It checks the connection string for common mistakes, connects, asks the server to "ping",
   writes one test document, reads it back, deletes it, and disconnects. Nothing is left behind in your database.
   Your password and full connection string are never printed. */
const dns = require('node:dns');
const { connectMongo, closeMongo, mongoose, uriProblems, scrub } = require('../src/mongo');

(async () => {
  console.log('Checking MONGODB_URI in backend/.env …');
  const problems = uriProblems();
  if (problems.length) {
    console.error('✖ MONGODB_URI needs fixing:');
    for (const p of problems) console.error('  → ' + p);
    process.exit(1);
  }
  console.log('✔ The connection string looks right (starts with mongodb+srv://, has a username and password, no placeholder).');
  try {
    await connectMongo();
    const ping = await mongoose.connection.db.admin().ping();
    console.log('✔ Ping:', ping.ok === 1 ? 'the database answered' : JSON.stringify(ping));

    const col = mongoose.connection.db.collection('connection_checks');
    const { insertedId } = await col.insertOne({ checkedAt: new Date() });
    const back = await col.findOne({ _id: insertedId });
    await col.deleteOne({ _id: insertedId });
    console.log('✔ Write, read and delete:', back ? 'working' : 'could not read the test document back');
    console.log(`✔ Database name: "${mongoose.connection.name}" (change MONGODB_DB in backend/.env to use another name)`);
    console.log('\nStep 2 is complete: your backend can use MongoDB Atlas.');
  } catch (e) {
    const msg = scrub(e.message);
    console.error('✖ Could not use MongoDB:', msg);
    if (/bad auth|authentication failed/i.test(msg)) {
      console.error('  → The database username or password is wrong.');
      console.error('    Fix: Atlas → Security → Database Access → Edit your user → Edit Password. Use letters and numbers only,');
      console.error('    then put the new password into MONGODB_URI in backend/.env (replacing the old one).');
    } else if (/querySrv|ECONNREFUSED.*_mongodb\._tcp|ESERVFAIL/i.test(msg)) {
      console.error('  → Your internet connection could not look up the Atlas address (a "DNS" problem, common on some Wi-Fi and mobile networks).');
      console.error('    Fix 1: try again on another network, or set your computer\'s DNS to 8.8.8.8 (Google) or 1.1.1.1 (Cloudflare).');
      console.error('    Fix 2: in Atlas → Connect → Drivers, choose the older Node.js version (2.2.12 or later) to get a mongodb:// string that needs no lookup.');
      console.error('    Your computer is using these DNS servers: ' + dns.getServers().join(', '));
    } else if (/ENOTFOUND/i.test(msg)) {
      console.error('  → The cluster address is wrong, or there is no internet connection. Copy the string again from Atlas → Connect → Drivers.');
    } else if (/timed out|Server selection|ReplicaSetNoPrimary/i.test(msg)) {
      console.error('  → Atlas did not answer. Most often your IP address is not allowed yet.');
      console.error('    Fix: Atlas → Security → Network Access → Add IP Address → Add Current IP Address, wait 1–2 minutes, then try again.');
      console.error('    (Also check that the cluster is not paused in Atlas.)');
    } else if (/not authorized|unauthorized/i.test(msg)) {
      console.error('  → The database user has no permission. Atlas → Database Access → Edit user → role "Read and write to any database".');
    }
    process.exitCode = 1;
  } finally {
    await closeMongo();
  }
})();
