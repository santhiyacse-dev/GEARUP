/* MongoDB Atlas connection.

   The connection string lives ONLY in backend/.env as MONGODB_URI. It contains your database password,
   so it must never go into the website's files, into git, or into a chat. This file never prints it:
   log messages show the address with the username and password hidden.

   connectMongo()  opens one shared connection when the server starts
   mongoStatus()   tells /api/health whether the database is reachable (never the address)
   uriProblems()   spots common copy-and-paste mistakes in MONGODB_URI, without showing it */
const mongoose = require('mongoose');

/* show the address without the username and password, for log messages */
const safe = uri => String(uri).replace(/\/\/[^@/]*@/, '//****:****@');
/* remove a connection string from any text (error messages can contain parts of it) */
const scrub = (text, uri = process.env.MONGODB_URI) => {
  let t = String(text);
  if (uri) t = t.split(uri).join(safe(uri));
  return t.replace(/(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/g, '$1****:****@');
};

/* common mistakes when pasting the connection string from Atlas. Returns a list of plain-English problems. */
function uriProblems(uri = process.env.MONGODB_URI) {
  const u = String(uri || '');
  const out = [];
  if (!u.trim()) return ['MONGODB_URI is empty. Paste your Atlas connection string after MONGODB_URI= in backend/.env'];
  if (/^\s|\s$/.test(u) || /\s/.test(u.trim())) out.push('It contains spaces. The whole string must be on one line with no spaces.');
  if (/^["']|["']$/.test(u.trim())) out.push('It has quotes around it. Remove the " or \' marks: MONGODB_URI=mongodb+srv://...');
  const v = u.trim().replace(/^["']|["']$/g, '');
  if (!/^mongodb(\+srv)?:\/\//.test(v)) out.push('It must start with mongodb+srv:// (copy it from Atlas: Connect → Drivers).');
  if (/<db_password>|<password>|<username>/i.test(v)) out.push('It still has the <db_password> placeholder. Replace <db_password> (including the < >) with your database user\'s password.');
  /* the part between "://" and the cluster address: username:password@ */
  const rest = v.replace(/^mongodb(\+srv)?:\/\//, '');
  const at = rest.lastIndexOf('@');
  if (/^mongodb/.test(v) && at < 0) out.push('It has no username and password in it (the part before @).');
  if (at >= 0) {
    const userinfo = rest.slice(0, at), password = userinfo.split(':').slice(1).join(':');
    if (!userinfo.includes(':') || !password) out.push('The password part is missing (it should look like username:password@).');
    else if (/[@:/?#[\]]/.test(password) || (/%/.test(password) && !/%[0-9a-f]{2}/i.test(password))) {
      out.push('The password contains a special character (@ : / ? # or %). The easy fix: in Atlas → Database Access, change the database user\'s password to letters and numbers only, then paste it again.');
    }
  }
  return out;
}

async function connectMongo(uri = process.env.MONGODB_URI) {
  if (!uri) {
    console.warn('MongoDB: MONGODB_URI is not set in backend/.env, so the server is running without MongoDB.');
    return null;
  }
  const problems = uriProblems(uri);
  if (problems.length) throw new Error('MONGODB_URI in backend/.env needs fixing: ' + problems.join(' '));
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => console.warn('MongoDB: disconnected'));
  mongoose.connection.on('reconnected', () => console.log('MongoDB: reconnected'));
  try {
    await mongoose.connect(uri.trim(), {
      dbName: process.env.MONGODB_DB || 'veera_gearup',   // database name inside your cluster
      serverSelectionTimeoutMS: 10000                    // give up after 10 s instead of hanging
    });
  } catch (e) {
    throw new Error(scrub(e.message, uri));   // never let the password reach a log
  }
  console.log(`MongoDB: connected to ${safe(uri)} (database "${mongoose.connection.name}")`);
  return mongoose.connection;
}

const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
function mongoStatus() {
  if (!process.env.MONGODB_URI) return { configured: false, state: 'not configured' };
  return { configured: true, state: STATES[mongoose.connection.readyState] || 'unknown', database: mongoose.connection.name || null };
}

async function closeMongo() { if (mongoose.connection.readyState) await mongoose.disconnect(); }

module.exports = { connectMongo, mongoStatus, closeMongo, mongoose, safe, scrub, uriProblems };
