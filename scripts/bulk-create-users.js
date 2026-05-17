#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import admin from 'firebase-admin';

function usage() {
  console.log(`
Usage:
  node scripts/bulk-create-users.js data/students.json

Requirements:
  1. Install dependencies: npm install firebase-admin
  2. Set GOOGLE_APPLICATION_CREDENTIALS to a Firebase service-account JSON file
  3. Enable Authentication (Email/Password) and Firestore in your Firebase project
`);
}

function normalizeStudent(record) {
  const rollNo = String(record.rollNo || record.rollNumber || '').trim();
  const name = String(record.name || '').trim();
  const program = String(record.program || '').trim();

  if (!rollNo || !name) {
    throw new Error(`Invalid student record: ${JSON.stringify(record)}`);
  }

  return {
    rollNo,
    name,
    program,
    email: String(record.email || `${rollNo}@hostel.com`).trim().toLowerCase(),
    password: String(record.password || rollNo).trim(),
    role: record.role || 'student'
  };
}

async function readStudents(filePath) {
  const absolutePath = path.resolve(process.cwd(), filePath);
  const raw = await fs.readFile(absolutePath, 'utf8');
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error('Student file must be a JSON array.');
  }

  return parsed.map(normalizeStudent);
}

async function ensureFirebase() {
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault()
    });
  }

  return {
    auth: admin.auth(),
    db: admin.firestore()
  };
}

async function upsertAuthUser(auth, student) {
  try {
    const existing = await auth.getUserByEmail(student.email);
    await auth.updateUser(existing.uid, {
      displayName: student.name,
      password: student.password
    });
    return existing.uid;
  } catch (error) {
    if (error.code !== 'auth/user-not-found') {
      throw error;
    }

    const created = await auth.createUser({
      email: student.email,
      password: student.password,
      displayName: student.name
    });
    return created.uid;
  }
}

async function saveUserProfile(auth, db, uid, student) {
  await db.collection('users').doc(uid).set({
    uid,
    rollNo: student.rollNo,
    rollNumber: student.rollNo,
    name: student.name,
    program: student.program,
    email: student.email,
    role: student.role
  }, { merge: true });

  if (student.role === 'admin') {
    await auth.setCustomUserClaims(uid, { role: 'admin' });
  }
}

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    usage();
    process.exit(1);
  }

  const students = await readStudents(filePath);
  const { auth, db } = await ensureFirebase();

  console.log(`Importing ${students.length} students...`);

  for (const student of students) {
    const uid = await upsertAuthUser(auth, student);
    await saveUserProfile(auth, db, uid, student);
    console.log(`Imported ${student.rollNo} -> ${student.email}`);
  }

  console.log('Bulk import completed.');
}

main().catch((error) => {
  console.error('Bulk import failed:', error.message);
  process.exit(1);
});
