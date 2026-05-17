import { getFirestore, collection, addDoc, query, where, getDocs, doc, updateDoc, orderBy, getDoc } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';
import { db } from './auth.js';
import { getCurrentUser } from './auth.js';
import { showAlert, formatDate, formatTime } from './utils.js';
import { USE_MOCK_DATA } from './firebase-config.js';
import { addMockOutpass, getAllMockOutpasses, getMockOutpassesByUser, getMockUserProfile, markMockOutpassEntry, updateMockOutpassStatus } from './mock-db.js';

const outpassForm = document.getElementById('outpassForm');
const outpassesList = document.getElementById('outpassesList');

function isMissingIndexError(error) {
  return error?.code === 'failed-precondition' || String(error?.message || '').toLowerCase().includes('requires an index');
}

function getTimestampValue(entry) {
  const data = typeof entry?.data === 'function' ? entry.data() : entry || {};
  const raw = data.timestamp;
  if (raw && typeof raw.toDate === 'function') return raw.toDate().getTime();
  if (raw instanceof Date) return raw.getTime();
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeOutpassRecord(entry) {
  if (typeof entry?.data === 'function') {
    return { id: entry.id, ...entry.data() };
  }
  return entry;
}

async function fetchUserOutpassRecords(user) {
  if (!user) return [];

  if (USE_MOCK_DATA) {
    return getMockOutpassesByUser(user.uid).map((entry) => ({ ...entry }));
  }

  let docs = [];
  try {
    const q = query(
      collection(db, 'outpasses'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc')
    );
    const snapshot = await getDocs(q);
    docs = snapshot.docs;
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;

    const fallbackQ = query(
      collection(db, 'outpasses'),
      where('userId', '==', user.uid)
    );
    const fallbackSnapshot = await getDocs(fallbackQ);
    docs = fallbackSnapshot.docs.sort((a, b) => getTimestampValue(b) - getTimestampValue(a));
  }

  return docs.map(normalizeOutpassRecord);
}

// Create outpass request
export async function createOutpass(reason, fromDate, fromTime, toDate, toTime, parentContact) {
  const user = getCurrentUser();
  if (!user) return;

  try {
    if (USE_MOCK_DATA) {
      const profile = getMockUserProfile(user.uid);
      addMockOutpass({
        userId: user.uid,
        name: profile?.name || user.name || user.email.split('@')[0].toUpperCase(),
        rollNo: profile?.rollNo || profile?.rollNumber || user.rollNo || 'N/A',
        rollNumber: profile?.rollNumber || profile?.rollNo || user.rollNo || 'N/A',
        reason,
        fromDate,
        fromTime,
        toDate,
        toTime,
        parentContact
      });
      showAlert('Outpass request submitted!', 'success');
      outpassForm.reset();
      loadUserOutpasses();
      return;
    }

    const profileDoc = await getDoc(doc(db, 'users', user.uid));
    const profile = profileDoc.exists() ? profileDoc.data() : {};

    await addDoc(collection(db, 'outpasses'), {
      userId: user.uid,
      name: profile.name || user.name || user.email.split('@')[0].toUpperCase(),
      rollNo: profile.rollNo || profile.rollNumber || user.rollNo || 'N/A',
      rollNumber: profile.rollNumber || profile.rollNo || user.rollNo || 'N/A',
      reason,
      fromDate,
      fromTime,
      toDate,
      toTime,
      parentContact,
      status: 'pending',
      timestamp: new Date()
    });
    showAlert('Outpass request submitted!', 'success');
    outpassForm.reset();
    loadUserOutpasses();
  } catch (error) {
    showAlert('Error: ' + error.message, 'error');
  }
}

// Load user's outpasses
export async function loadUserOutpasses() {
  const user = getCurrentUser();
  if (!user) return;

  try {
    const records = await fetchUserOutpassRecords(user);
    displayOutpasses(records);
  } catch (error) {
    console.error('Load outpasses error:', error);
    outpassesList.innerHTML = '<p class="text-center panel-note">Unable to load outpass requests right now.</p>';
  }
}

function displayOutpasses(docs) {
  outpassesList.innerHTML = docs.length ? '' : '<p class="text-center panel-note">No outpass requests. Create one above!</p>';
  
  docs.forEach((entry) => {
    const data = normalizeOutpassRecord(entry);
    let statusClass, statusIcon;
    switch(data.status) {
      case 'approved': statusClass = 'status-approved'; statusIcon = 'fa-check-circle'; break;
      case 'rejected': statusClass = 'status-rejected'; statusIcon = 'fa-times-circle'; break;
      default: statusClass = 'status-pending'; statusIcon = 'fa-clock'; break;
    }

    const hasCampusEntry = Boolean(data.enteredCampusDate && data.enteredCampusTime);
    const entryAction = data.status === 'approved' && !hasCampusEntry
      ? `<button class="btn btn-secondary mt-3" onclick="markCampusEntry('${data.id}')">
          <i class="fas fa-door-open"></i> Mark Entered Campus
        </button>`
      : '';
    
    outpassesList.innerHTML += `
      <div class="card mb-4">
        <div class="flex justify-between items-center mb-3">
          <h4>${data.reason}</h4>
          <span class="status-badge ${statusClass}">
            <i class="fas ${statusIcon}"></i> ${data.status.toUpperCase()}
          </span>
        </div>
        <p><strong>Out:</strong> ${formatDate(data.fromDate)} ${data.fromTime ? `at ${formatTime(data.fromTime)}` : ''}</p>
        <p><strong>In:</strong> ${formatDate(data.toDate)} ${data.toTime ? `at ${formatTime(data.toTime)}` : ''}</p>
        <p><strong>Parent Contact:</strong> ${data.parentContact || 'N/A'}</p>
        <p><strong>Campus Entry:</strong> ${hasCampusEntry ? `${formatDate(data.enteredCampusDate)} at ${formatTime(data.enteredCampusTime)}` : 'Not marked yet'}</p>
        <div class="flex gap-2 mt-3 panel-note">
          <span>${formatDate(typeof data.timestamp?.toDate === 'function' ? data.timestamp.toDate() : data.timestamp)}</span>
          <span>${formatTime(typeof data.timestamp?.toDate === 'function' ? data.timestamp.toDate() : data.timestamp)}</span>
          <span>${data.name}</span>
        </div>
        ${entryAction}
      </div>
    `;
  });
}

export async function markCampusEntry(outpassId) {
  const now = new Date();
  const entryData = {
    enteredCampusDate: now.toISOString().split('T')[0],
    enteredCampusTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    enteredCampusAt: now
  };

  try {
    if (USE_MOCK_DATA) {
      markMockOutpassEntry(outpassId, entryData);
      await loadUserOutpasses();
      return;
    }

    await updateDoc(doc(db, 'outpasses', outpassId), entryData);
    await loadUserOutpasses();
  } catch (error) {
    showAlert('Error: ' + error.message, 'error');
  }
}

// Admin approve/reject
export async function updateOutpassStatus(outpassId, status) {
  try {
    if (USE_MOCK_DATA) {
      updateMockOutpassStatus(outpassId, status);
      showAlert(`Outpass ${status}`, 'success');
      if (window.loadAdminDashboard) {
        window.loadAdminDashboard();
      }
      return;
    }

    await updateDoc(doc(db, 'outpasses', outpassId), { status });
    showAlert(`Outpass ${status}`, 'success');
    if (window.loadAdminDashboard) {
      window.loadAdminDashboard();
    }
  } catch (error) {
    showAlert('Error: ' + error.message, 'error');
  }
}

// Load all for admin
export async function loadAdminOutpasses() {
  if (USE_MOCK_DATA) {
    return getAllMockOutpasses();
  }

  const q = query(collection(db, 'outpasses'), orderBy('timestamp', 'desc'));
  const snapshot = await getDocs(q);
  return snapshot.docs;
}

export async function getApprovedOutpassForCurrentUser() {
  const user = getCurrentUser();
  if (!user) return null;

  const records = await fetchUserOutpassRecords(user);
  return records.find((entry) => entry.status === 'approved') || null;
}

// Get recent COMPLETED outpasses (approved + entered campus) for dashboard
export async function getRecentCompletedOutpasses(userId, limit = 5) {
  if (!userId) return [];

  let records = [];
  const user = { uid: userId }; // Minimal user object for fetchUserOutpassRecords

  try {
    records = await fetchUserOutpassRecords(user);
  } catch (error) {
    console.error('Error fetching outpasses:', error);
    return [];
  }

  // Filter: approved AND has campus entry (completed)
  const completed = records.filter(entry => 
    entry.status === 'approved' && entry.enteredCampusDate
  );

  // Already sorted desc by timestamp from fetchUserOutpassRecords
  return completed.slice(0, limit);
}

// Init page
export function initOutpassPage() {
  if (outpassForm) {
    outpassForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = document.getElementById('outpassReason').value.trim();
      const from = document.getElementById('fromDate').value;
      const fromTime = document.getElementById('fromTime').value;
      const to = document.getElementById('toDate').value;
      const toTime = document.getElementById('toTime').value;
      const parentContact = document.getElementById('parentContact').value.trim();
      const startDateTime = new Date(`${from}T${fromTime || '00:00'}`);
      const endDateTime = new Date(`${to}T${toTime || '00:00'}`);
      if (reason && from && fromTime && to && toTime && parentContact && startDateTime <= endDateTime) {
        createOutpass(reason, from, fromTime, to, toTime, parentContact);
      } else {
        showAlert('Please fill valid dates, times, and parent contact.', 'error');
      }
    });
  }
  loadUserOutpasses();
}

// Global export for non-module HTML (CORS file:// fix)
window.initOutpassPage = initOutpassPage;
window.markCampusEntry = markCampusEntry;
window.getApprovedOutpassForCurrentUser = getApprovedOutpassForCurrentUser;
window.getRecentCompletedOutpasses = getRecentCompletedOutpasses;
