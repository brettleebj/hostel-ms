import { getFirestore, collection, addDoc, query, where, getDocs, doc, getDoc, updateDoc, orderBy } from 'https://www.gstatic.com/firebasejs/10.13.1/firebase-firestore.js';
import { db, getCurrentUser } from './auth.js';
import { showAlert, formatDate } from './utils.js';
import { USE_MOCK_DATA } from './firebase-config.js';
import { addMockComplaint, getAllMockComplaints, getMockComplaintsByUser, getMockUserProfile, resolveMockComplaint } from './mock-db.js';

const complaintForm = document.getElementById('complaintForm');
const complaintsList = document.getElementById('complaintsList');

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

// Create new complaint
export async function createComplaint(title, description) {
  const user = getCurrentUser();
  if (!user) return;

  try {
    if (USE_MOCK_DATA) {
      const userData = getMockUserProfile(user.uid) || {};
      addMockComplaint({
        userId: user.uid,
        name: userData.name || user.email.split('@')[0].toUpperCase(),
        rollNo: userData.rollNo || userData.rollNumber || 'N/A',
        rollNumber: userData.rollNumber || 'N/A',
        title,
        description
      });
      showAlert('Complaint submitted successfully!', 'success');
      complaintForm.reset();
      loadUserComplaints();
      return;
    }

    // Get user profile for proper name/rollNumber
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    const userData = userDoc.exists() ? userDoc.data() : {};
    
    await addDoc(collection(db, 'complaints'), {
      userId: user.uid,
      name: userData.name || user.name || user.email.split('@')[0].toUpperCase(),
      rollNo: userData.rollNo || userData.rollNumber || user.rollNo || 'N/A',
      rollNumber: userData.rollNumber || userData.rollNo || user.rollNo || 'N/A',
      title,
      description,
      status: 'pending',
      timestamp: new Date()
    });
    showAlert('✅ Complaint submitted successfully!', 'success');
    complaintForm.reset();
    loadUserComplaints();
  } catch (error) {
    showAlert('Error: ' + error.message, 'error');
  }
}

// Load user's complaints
export async function loadUserComplaints() {
  const user = getCurrentUser();
  if (!user) return;

  try {
    if (USE_MOCK_DATA) {
      displayComplaints(getMockComplaintsByUser(user.uid));
      return;
    }

    let docs = [];
    try {
      const q = query(
        collection(db, 'complaints'),
        where('userId', '==', user.uid),
        orderBy('timestamp', 'desc')
      );
      const snapshot = await getDocs(q);
      docs = snapshot.docs;
    } catch (error) {
      if (!isMissingIndexError(error)) throw error;

      // Fallback when the composite index is not created yet.
      const fallbackQ = query(
        collection(db, 'complaints'),
        where('userId', '==', user.uid)
      );
      const fallbackSnapshot = await getDocs(fallbackQ);
      docs = fallbackSnapshot.docs.sort((a, b) => getTimestampValue(b) - getTimestampValue(a));
    }

    displayComplaints(docs);
  } catch (error) {
    console.error('Load complaints error:', error);
    complaintsList.innerHTML = '<p class="text-center panel-note">Unable to load complaints right now.</p>';
  }
}

function displayComplaints(docs) {
  complaintsList.innerHTML = docs.length ? '' : '<p class="text-center panel-note">No complaints yet. Create one above!</p>';
  
  docs.forEach((entry) => {
    const data = typeof entry.data === 'function' ? entry.data() : entry;
    const statusClass = data.status === 'resolved' ? 'status-resolved' : 'status-pending';
    complaintsList.innerHTML += `
      <div class="card mb-4">
        <div class="flex justify-between items-center mb-3">
          <h4>${data.title}</h4>
          <span class="status-badge ${statusClass}">${data.status.toUpperCase()}</span>
        </div>
        <p>${data.description}</p>
        <div class="flex gap-2 mt-3 panel-note">
          <span>${formatDate(typeof data.timestamp?.toDate === 'function' ? data.timestamp.toDate() : data.timestamp)}</span>
          <span>${data.name}</span>
        </div>
      </div>
    `;
  });
}

// Admin resolve complaint (for admin pages)
export async function resolveComplaint(complaintId) {
  try {
    if (USE_MOCK_DATA) {
      resolveMockComplaint(complaintId);
      showAlert('Complaint marked as resolved', 'success');
      if (window.loadAdminDashboard) {
        window.loadAdminDashboard();
      }
      return;
    }

    await updateDoc(doc(db, 'complaints', complaintId), { status: 'resolved' });
    showAlert('Complaint marked as resolved', 'success');
    if (window.loadAdminDashboard) {
      window.loadAdminDashboard();
    }
  } catch (error) {
    showAlert('Error: ' + error.message, 'error');
  }
}

// Load all complaints for admin
export async function loadAdminComplaints() {
  try {
    if (USE_MOCK_DATA) {
      return getAllMockComplaints();
    }

    const q = query(collection(db, 'complaints'), orderBy('timestamp', 'desc'));
    const snapshot = await getDocs(q);
    // Display logic in admin page
    return snapshot.docs;
  } catch (error) {
    console.error(error);
  }
}

// Init complaints page
export function initComplaintsPage() {
  if (complaintForm) {
    complaintForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('complaintTitle').value.trim();
      const desc = document.getElementById('complaintDesc').value.trim();
      if (title && desc) createComplaint(title, desc);
    });
  }
  loadUserComplaints();
}

// Global export for non-module HTML (CORS file:// fix)
window.initComplaintsPage = initComplaintsPage;
