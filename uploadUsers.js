import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import admin from 'firebase-admin';

function usage() {
  console.log(`
Usage:
  node uploadUsers.js [students.json]

Defaults:
  students.json -> data/students.template.json
  credentials   -> ./serviceAccountKey.json
`);
}

function normalizeUser(record) {
  const rollNo = String(record.rollNo || record.rollNumber || '').trim();
  const name = String(record.name || '').trim();
  const role = String(record.role || 'student').trim().toLowerCase();
  const email = String(record.email || (rollNo ? `${rollNo}@hostel.com` : '')).trim().toLowerCase();
  const password = String(record.password || rollNo).trim();

  if (!email || !password || !name) {
    throw new Error(`Invalid user record: ${JSON.stringify(record)}`);
  }

  return {
    rollNo,
    name,
    role,
    email,
    password
  };
}

async function readUsers(filePath) {
  const raw = await fs.readFile(path.resolve(process.cwd(), filePath), 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error('Input file must be a JSON array.');
  }

  return parsed.map(normalizeUser);
}

async function initFirebase() {
  const serviceAccountPath = path.resolve(process.cwd(), 'serviceAccountKey.json');
  const serviceAccountRaw = await fs.readFile(serviceAccountPath, 'utf8');
  const serviceAccount = JSON.parse(serviceAccountRaw);

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }

  return {
    auth: admin.auth(),
    db: admin.firestore()
  };
}

async function createOrUpdateUser(auth, user) {
  try {
    const existing = await auth.getUserByEmail(user.email);
    await auth.updateUser(existing.uid, {
      displayName: user.name,
      password: user.password
    });
    return existing.uid;
  } catch (error) {
    if (error.code !== 'auth/user-not-found') {
      throw error;
    }

    const created = await auth.createUser({
      email: user.email,
      password: user.password,
      displayName: user.name
    });
    return created.uid;
  }
}

async function saveProfile(auth, db, uid, user) {
  await db.collection('users').doc(uid).set({
    uid,
    rollNo: user.rollNo,
    rollNumber: user.rollNo,
    name: user.name,
    email: user.email,
    role: user.role
  }, { merge: true });

  if (user.role === 'admin') {
    await auth.setCustomUserClaims(uid, { role: 'admin' });
  }
}

async function main() {
  if (process.argv.includes('--help')) {
    usage();
    return;
  }

  const filePath = process.argv[2] || 'data/students.template.json';
  const users = await readUsers(filePath);
  const { auth, db } = await initFirebase();

  console.log(`Uploading ${users.length} users from ${filePath}...`);

  for (const user of users) {
    const uid = await createOrUpdateUser(auth, user);
    await saveProfile(auth, db, uid, user);
    console.log(`Created/updated: ${user.email}`);
  }
}

main().catch((error) => {
  console.error('Upload failed:', error.message);
  process.exit(1);
});
