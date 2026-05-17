import { getFirestore, collection, query, where, getDocs, orderBy, getCountFromServer } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';
import { db, getCurrentUser } from './auth.js';
import { showAlert, formatDate, formatTime } from './utils.js';
import { resolveComplaint } from './complaints.js';
import { updateOutpassStatus } from './outpass.js';
import { USE_MOCK_DATA } from './firebase-config.js';
import { countMockStudents, countPendingMockComplaints, countPendingMockOutpasses, getAllMockComplaints, getAllMockOutpasses, getMockAttendanceForToday, getMockStudents } from './mock-db.js';

// DOM elements
const stats = {
  totalStudents: document.getElementById('totalStudents'),
  presentToday: document.getElementById('presentToday'),
  pendingComplaints: document.getElementById('pendingComplaints'),
  pendingOutpasses: document.getElementById('pendingOutpasses')
};

const tables = {
  attendanceTable: document.getElementById('attendanceTableBody'),
  complaintsTable: document.getElementById('complaintsTableBody'),
  outpassesTable: document.getElementById('outpassesTableBody')
};

const liveSyncNote = document.getElementById('liveSyncNote');
let autoRefreshTimer = null;

function isMissingIndexError(error) {
  return error?.code === 'failed-precondition' || String(error?.message || '').toLowerCase().includes('requires an index');
}

function getAttendanceTimeValue(docItem) {
  const timeValue = String(docItem?.data?.().time || '');
  const [hours, minutes] = timeValue.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return (hours * 60) + minutes;
}

function updateLiveSyncNote() {
  if (liveSyncNote) {
    liveSyncNote.textContent = `Live sync active - last updated ${new Date().toLocaleTimeString()}`;
  }
}

function isAdminUser(user) {
  return user && (user.role === 'admin' || user.role === 'warden');
}

function formatTimestampParts(value) {
  const dateValue = typeof value?.toDate === 'function' ? value.toDate() : value;
  return {
    date: formatDate(dateValue),
    time: formatTime(dateValue)
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Load all admin stats and tables
export async function loadAdminDashboard() {
  const user = getCurrentUser();
  if (!isAdminUser(user)) {
    window.location.href = 'login.html';
    return;
  }

  try {
    // Stats
    await loadStats();
    
    // Tables
    await loadAttendanceTable();
    await loadComplaintsTable();
    await loadOutpassesTable();
    updateLiveSyncNote();
  } catch (error) {
    showAlert('Dashboard load error: ' + error.message, 'error');
  }
}

// Load overview stats
async function loadStats() {
  if (USE_MOCK_DATA) {
    stats.totalStudents.textContent = countMockStudents();
    stats.presentToday.textContent = getMockAttendanceForToday().length;
    stats.pendingComplaints.textContent = countPendingMockComplaints();
    stats.pendingOutpasses.textContent = countPendingMockOutpasses();
    return;
  }

  // Total students
  const studentsQuery = query(collection(db, 'users'), where('role', '==', 'student'));
  const studentsSnap = await getCountFromServer(studentsQuery);
  stats.totalStudents.textContent = studentsSnap.data().count;

  // Present today
  const today = new Date().toISOString().split('T')[0];
  const presentQuery = query(collection(db, 'attendance'), where('date', '==', today), where('status', '==', 'present'));
  const presentSnap = await getCountFromServer(presentQuery);
  stats.presentToday.textContent = presentSnap.data().count;

  // Pending complaints
  const complaintsQuery = query(collection(db, 'complaints'), where('status', '==', 'pending'));
  const complaintsSnap = await getCountFromServer(complaintsQuery);
  stats.pendingComplaints.textContent = complaintsSnap.data().count;

  // Pending outpasses
  const outpassesQuery = query(collection(db, 'outpasses'), where('status', '==', 'pending'));
  const outpassesSnap = await getCountFromServer(outpassesQuery);
  stats.pendingOutpasses.textContent = outpassesSnap.data().count;
}

// Today's attendance table
async function loadAttendanceTable() {
  if (USE_MOCK_DATA) {
    const students = getMockStudents();
    const records = getMockAttendanceForToday();
    const attendanceByUserId = new Map(records.map((record) => [record.userId, record]));
    const today = new Date().toISOString().split('T')[0];

    tables.attendanceTable.innerHTML = students.length ?
      '' :
      '<tr><td colspan="6" class="text-center py-4" style="color: #64748b;">No students available</td></tr>';

    students.forEach((student) => {
      const data = attendanceByUserId.get(student.uid);
      const isPresent = Boolean(data);
      const statusClass = isPresent ? 'status-present' : 'status-rejected';
      const locationText = isPresent
        ? `${Number(data.latitude).toFixed(4)}, ${Number(data.longitude).toFixed(4)}`
        : 'Not marked';

      tables.attendanceTable.innerHTML += `
      <tr>
        <td><strong>${student.rollNo || student.rollNumber || 'N/A'}</strong></td>
        <td>${student.name || student.email}</td>
        <td>${formatDate(today)}</td>
        <td>${isPresent ? escapeHtml(data.time) : '--'}</td>
        <td>${locationText}</td>
        <td><span class="status-badge ${statusClass}">${isPresent ? 'PRESENT' : 'ABSENT'}</span></td>
      </tr>
    `;
    });
    return;
  }

  const today = new Date().toISOString().split('T')[0];
  const studentsQuery = query(collection(db, 'users'), where('role', '==', 'student'));
  const studentsSnapshot = await getDocs(studentsQuery);
  let attendanceDocs = [];

  try {
    const q = query(collection(db, 'attendance'), where('date', '==', today), orderBy('time'));
    const snapshot = await getDocs(q);
    attendanceDocs = snapshot.docs;
  } catch (error) {
    if (!isMissingIndexError(error)) throw error;

    // Fallback when composite index (date + time) is not ready.
    const fallbackQ = query(collection(db, 'attendance'), where('date', '==', today));
    const fallbackSnapshot = await getDocs(fallbackQ);
    attendanceDocs = fallbackSnapshot.docs.sort((a, b) => getAttendanceTimeValue(a) - getAttendanceTimeValue(b));
  }

  const attendanceByUserId = new Map();
  attendanceDocs.forEach((docItem) => {
    attendanceByUserId.set(docItem.data().userId, docItem.data());
  });

  tables.attendanceTable.innerHTML = studentsSnapshot.empty ?
    '<tr><td colspan="6" class="text-center py-4 panel-note">No students available</td></tr>' : '';

  studentsSnapshot.forEach((studentDoc) => {
    const student = studentDoc.data();
    const data = attendanceByUserId.get(studentDoc.id);
    const isPresent = Boolean(data);
    tables.attendanceTable.innerHTML += `
      <tr>
        <td><strong>${student.rollNo || student.rollNumber || 'N/A'}</strong></td>
        <td>${student.name || student.email}</td>
        <td>${formatDate(today)}</td>
        <td>${isPresent ? formatTime(data.time) : '--'}</td>
        <td>${isPresent ? `${data.latitude.toFixed(4)}, ${data.longitude.toFixed(4)}` : 'Not marked'}</td>
        <td><span class="status-badge ${isPresent ? 'status-present' : 'status-rejected'}">${isPresent ? 'PRESENT' : 'ABSENT'}</span></td>
      </tr>
    `;
  });
}

// Complaints management table
async function loadComplaintsTable() {
  if (USE_MOCK_DATA) {
    const records = getAllMockComplaints();

    tables.complaintsTable.innerHTML = records.length ?
      '' :
      '<tr><td colspan="7" class="text-center py-4 panel-note">No complaints</td></tr>';

    records.forEach((data) => {
      const statusClass = data.status === 'resolved' ? 'status-resolved' : 'status-pending';
      const submittedAt = formatTimestampParts(data.timestamp);
      tables.complaintsTable.innerHTML += `
      <tr>
        <td><strong>${data.rollNo || data.rollNumber || 'N/A'}</strong></td>
        <td>${data.name}</td>
        <td>${data.title}</td>
        <td>${escapeHtml(data.description)}</td>
        <td>${submittedAt.date}</td>
        <td>${submittedAt.time}</td>
        <td>
          <span class="status-badge ${statusClass}">${data.status.toUpperCase()}</span>
          ${data.status === 'pending' ? `<button onclick="resolveComplaint('${data.id}')" class="btn btn-success btn-sm ms-2">
            <i class="fas fa-check"></i> Resolve
          </button>` : ''}
        </td>
      </tr>
    `;
    });
    return;
  }

  const q = query(collection(db, 'complaints'), orderBy('timestamp', 'desc'));
  const snapshot = await getDocs(q);
  
  tables.complaintsTable.innerHTML = snapshot.empty ? 
    '<tr><td colspan="7" class="text-center py-4 panel-note">No complaints</td></tr>' : '';
  
  snapshot.forEach(doc => {
    const data = doc.data();
    const statusClass = data.status === 'resolved' ? 'status-resolved' : 'status-pending';
    const submittedAt = formatTimestampParts(data.timestamp);
    tables.complaintsTable.innerHTML += `
      <tr>
        <td><strong>${data.rollNo || data.rollNumber || 'N/A'}</strong></td>
        <td>${data.name}</td>
        <td>${data.title}</td>
        <td>${escapeHtml(data.description)}</td>
        <td>${submittedAt.date}</td>
        <td>${submittedAt.time}</td>
        <td>
          <span class="status-badge ${statusClass}">${data.status.toUpperCase()}</span>
          ${data.status === 'pending' ? `<button onclick="resolveComplaint('${doc.id}')" class="btn btn-success btn-sm ms-2">
            <i class="fas fa-check"></i> Resolve
          </button>` : ''}
        </td>
      </tr>
    `;
  });
}

// Outpasses management table
async function loadOutpassesTable() {
  if (USE_MOCK_DATA) {
    const records = getAllMockOutpasses();

    tables.outpassesTable.innerHTML = records.length ?
      '' :
      '<tr><td colspan="10" class="text-center py-4 panel-note">No outpass requests</td></tr>';

    records.forEach((data) => {
      let actions = '';
      if (data.status === 'pending') {
        actions = `
        <button onclick="updateOutpassStatus('${data.id}', 'approved')" class="btn btn-success btn-sm me-1">
          <i class="fas fa-check"></i>
        </button>
        <button onclick="updateOutpassStatus('${data.id}', 'rejected')" class="btn btn-danger btn-sm">
          <i class="fas fa-times"></i>
        </button>
      `;
      }

      const requestedAt = formatTimestampParts(data.timestamp);
      tables.outpassesTable.innerHTML += `
      <tr>
        <td><strong>${data.rollNo || data.rollNumber || 'N/A'}</strong></td>
        <td>${data.name}</td>
        <td>${data.reason}</td>
        <td>${data.parentContact || 'N/A'}</td>
        <td>${formatDate(data.fromDate)}${data.fromTime ? `<br><span class="panel-note">${escapeHtml(formatTime(data.fromTime))}</span>` : ''}</td>
        <td>${formatDate(data.toDate)}${data.toTime ? `<br><span class="panel-note">${escapeHtml(formatTime(data.toTime))}</span>` : ''}</td>
        <td>${data.enteredCampusDate ? `${formatDate(data.enteredCampusDate)}<br><span class="panel-note">${escapeHtml(formatTime(data.enteredCampusTime))}</span>` : 'Not entered'}</td>
        <td>${requestedAt.date}</td>
        <td>${requestedAt.time}</td>
        <td>
          <span class="status-badge status-${data.status}">${data.status.toUpperCase()}</span>
          ${actions}
        </td>
      </tr>
    `;
    });
    return;
  }

  const q = query(collection(db, 'outpasses'), orderBy('timestamp', 'desc'));
  const snapshot = await getDocs(q);
  
  tables.outpassesTable.innerHTML = snapshot.empty ? 
    '<tr><td colspan="10" class="text-center py-4 panel-note">No outpass requests</td></tr>' : '';
  
  snapshot.forEach(doc => {
    const data = doc.data();
    let actions = '';
    if (data.status === 'pending') {
      actions = `
        <button onclick="updateOutpassStatus('${doc.id}', 'approved')" class="btn btn-success btn-sm me-1">
          <i class="fas fa-check"></i>
        </button>
        <button onclick="updateOutpassStatus('${doc.id}', 'rejected')" class="btn btn-danger btn-sm">
          <i class="fas fa-times"></i>
        </button>
      `;
    }
    
    const requestedAt = formatTimestampParts(data.timestamp);
    tables.outpassesTable.innerHTML += `
      <tr>
        <td><strong>${data.rollNo || data.rollNumber || 'N/A'}</strong></td>
        <td>${data.name}</td>
        <td>${data.reason}</td>
        <td>${data.parentContact || 'N/A'}</td>
        <td>${formatDate(data.fromDate)}${data.fromTime ? `<br><span class="panel-note">${escapeHtml(formatTime(data.fromTime))}</span>` : ''}</td>
        <td>${formatDate(data.toDate)}${data.toTime ? `<br><span class="panel-note">${escapeHtml(formatTime(data.toTime))}</span>` : ''}</td>
        <td>${data.enteredCampusDate ? `${formatDate(data.enteredCampusDate)}<br><span class="panel-note">${escapeHtml(formatTime(data.enteredCampusTime))}</span>` : 'Not entered'}</td>
        <td>${requestedAt.date}</td>
        <td>${requestedAt.time}</td>
        <td>
          <span class="status-badge status-${data.status}">${data.status.toUpperCase()}</span>
          ${actions}
        </td>
      </tr>
    `;
  });
}

// Global functions for onclick handlers
window.resolveComplaint = resolveComplaint;
window.updateOutpassStatus = updateOutpassStatus;

// Refresh button
window.refreshDashboard = loadAdminDashboard;

// Global export for non-module HTML (CORS file:// fix)
window.loadAdminDashboard = loadAdminDashboard;

function startLiveSync() {
  if (autoRefreshTimer) {
    return;
  }

  autoRefreshTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadAdminDashboard();
    }
  }, 3000);
}

window.addEventListener('storage', (event) => {
  if (event.key === 'hostelMockDb') {
    loadAdminDashboard();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    loadAdminDashboard();
  }
});

startLiveSync();
