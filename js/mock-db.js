let studentsData = [];
try {
  const response = await fetch('../data/task-users.json');
  studentsData = await response.json();
} catch (error) {
  console.warn('Failed to load task-users.json, using empty student list:', error);
}

// Mock users database - loads from task-users.json + adds admin/warden
const mockUsers = [
  // Admin
  {
    uid: 'mock-admin-000',
    email: 'admin@hostel.com',
    role: 'admin',
    name: 'Admin User',
    rollNo: 'admin',
    rollNumber: 'admin',
    program: 'Administration'
  },
  // Warden sample
  {
    uid: 'mock-warden-w001',
    email: 'warden@hostel.com', 
    role: 'warden',
    name: 'Warden Khanna',
    rollNo: 'W001',
    rollNumber: 'W001',
    program: 'Warden'
  },
  // Students from JSON
  ...studentsData.map(student => ({
    uid: `mock-student-${student.rollNo.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    email: `${student.rollNo.toLowerCase()}@hostel.com`,
    role: student.role || 'student',
    name: student.name,
    rollNo: student.rollNo,
    rollNumber: student.rollNo,
    program: 'B.Tech'
  }))
];

function findUserByUid(uid) {
  return mockUsers.find(user => user.uid === uid);
}

function findUserByRollNo(rollNo) {
  const normalized = rollNo.toLowerCase().replace(/[^a-z0-9]/g, '');
  return mockUsers.find(user => 
    user.rollNo.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized ||
    user.uid.includes(normalized)
  );
}

// Get mock user profile by uid (called by auth.js after "Firebase login")
export function getMockUserProfile(uid) {
  console.log('🔍 Mock lookup for uid:', uid);
  const user = findUserByUid(uid);
  if (user) {
    console.log('✅ Found mock user:', user.name, user.role);
  } else {
    console.error('❌ No mock user found for uid:', uid);
  }
  return user || null;
}

// Add mock user (for register testing)
export function addMockUser(userData) {
  const uid = userData.uid || `mock-${Date.now()}`;
  const user = { uid, ...userData };
  mockUsers.push(user);
  console.log('➕ Added mock user:', user.name);
  return user;
}

// For debugging - list all mock users
export function listMockUsers() {
  console.table(mockUsers.map(u => ({ rollNo: u.rollNo, name: u.name, role: u.role, uid: u.uid.substring(0,12)+'...' })));
}

// Mock attendance storage
let mockAttendanceRecords = [];
let mockComplaints = [];
let mockOutpasses = [];

// Add attendance record (called by attendance.js DEV_MODE)
export function addMockAttendance(record) {
  mockAttendanceRecords.push(record);
  console.log('✅ Mock attendance added:', record.name, record.date);
}

// Check if user marked attendance today
export function isMockAttendanceMarkedToday(uid) {
  const today = new Date().toISOString().split('T')[0];
  return mockAttendanceRecords.some(record => 
    record.userId === uid && record.date === today
  );
}

export function addMockComplaint(complaint) {
  const entry = {
    id: `mock-complaint-${Date.now()}`,
    status: 'pending',
    timestamp: new Date(),
    ...complaint
  };
  mockComplaints.unshift(entry);
  return entry;
}

export function getMockComplaintsByUser(uid) {
  return mockComplaints.filter((entry) => entry.userId === uid);
}

export function getAllMockComplaints() {
  return [...mockComplaints];
}

export function resolveMockComplaint(complaintId) {
  mockComplaints = mockComplaints.map((entry) =>
    entry.id === complaintId ? { ...entry, status: 'resolved' } : entry
  );
}

export function countPendingMockComplaints() {
  return mockComplaints.filter((entry) => entry.status === 'pending').length;
}

export function addMockOutpass(outpass) {
  const entry = {
    id: `mock-outpass-${Date.now()}`,
    status: 'pending',
    timestamp: new Date(),
    ...outpass
  };
  mockOutpasses.unshift(entry);
  return entry;
}

export function getMockOutpassesByUser(uid) {
  return mockOutpasses.filter((entry) => entry.userId === uid);
}

export function getAllMockOutpasses() {
  return [...mockOutpasses];
}

export function updateMockOutpassStatus(outpassId, status) {
  mockOutpasses = mockOutpasses.map((entry) =>
    entry.id === outpassId ? { ...entry, status } : entry
  );
}

export function markMockOutpassEntry(outpassId, entryData) {
  mockOutpasses = mockOutpasses.map((entry) =>
    entry.id === outpassId ? { ...entry, ...entryData } : entry
  );
}

export function countPendingMockOutpasses() {
  return mockOutpasses.filter((entry) => entry.status === 'pending').length;
}

export function getMockStudents() {
  return mockUsers.filter((user) => user.role === 'student');
}

export function countMockStudents() {
  return getMockStudents().length;
}

export function getMockAttendanceForToday() {
  const today = new Date().toISOString().split('T')[0];
  return mockAttendanceRecords.filter((entry) => entry.date === today);
}

// NEW: Get attendance history for last N days (for admin dashboard)
export function getMockAttendanceHistory(daysBack = 30) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysBack);
  const cutoffStr = cutoffDate.toISOString().split('T')[0];
  
  return mockAttendanceRecords
    .filter((entry) => entry.date >= cutoffStr)
    .sort((a, b) => new Date(b.date) - new Date(a.date) || b.time.localeCompare(a.time));
}

// NEW: Get all attendance records for specific user (for student dashboard)
export function getMockAttendanceByUser(userId) {
  return mockAttendanceRecords
    .filter((entry) => entry.userId === userId)
    .sort((a, b) => new Date(b.date) - new Date(a.date) || b.time.localeCompare(a.time));
}

// Export for global access
window.listMockUsers = listMockUsers;
window.mockUsers = mockUsers;

console.log(`📊 Loaded ${mockUsers.length} mock users (admin+warden+${studentsData.length} students)`);
